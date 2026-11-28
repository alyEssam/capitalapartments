// lib/matching.js - Top Trading Cycles with Verifiable Random Draw Priority
const db = require("./database");

class HousingMatchingEngine {
  constructor(options = {}) {
    // Default to random_draw as certified standard
    this.priorityRule = options.priorityRule || "random_draw"; 
    this.allowCycles = options.allowCycles !== false;
    this.maxCycleLength = options.maxCycleLength || 100;
    this.matchingMode = options.matchingMode || "ttc"; // "ttc" | "max_swaps"
  }

  // Calculate priority score for an agent (higher score = higher priority)
  calculatePriorityScore(user, rule = this.priorityRule) {
    if (rule === "random_draw") {
      // Certified Electronic Random Priority Number
      // Smaller random draw number = Higher priority in lottery
      const randNum = user.random_priority_number || Math.floor(100000 + Math.random() * 900000);
      return 10000000 - randNum;
    } 
    else if (rule === "lottery_rank") {
      const rank = user.lottery_rank ? Number(user.lottery_rank) : 99999;
      return 100000 - rank;
    } 
    else if (rule === "seniority_age") {
      if (!user.birth_date) return 0;
      const bDate = new Date(user.birth_date).getTime();
      return 10000000000000 - bDate;
    } 
    else if (rule === "submission_time") {
      const regTime = user.registered_at ? new Date(user.registered_at).getTime() : Date.now();
      return 10000000000000 - regTime;
    } 
    else {
      return Math.random() * 1000000;
    }
  }

  run() {
    const rawUsers = db.getAllUsers();
    const apartments = db.getAllApartments();
    const aptMap = new Map();
    apartments.forEach(a => aptMap.set(a.id, a));

    const eligibleAgents = [];
    const nonSwappers = [];
    const completedSwaps = [];
    const aptToOwnerMap = new Map();

    for (const u of rawUsers) {
      const fullUser = db.getUserByNationalId(u.national_id);
      if (!fullUser || !fullUser.original_apartment_id) {
        continue;
      }

      if (fullUser.swap_status === 'AGREED_DIRECT') {
        let partnerUser = null;
        if (fullUser.direct_partner_user_id) {
          partnerUser = db.getUserById(fullUser.direct_partner_user_id);
        }

        // A direct swap is ONLY valid if there is an actual different partner with a different apartment!
        const hasValidMutualSwap = partnerUser && 
                                   partnerUser.original_apartment_id && 
                                   Number(partnerUser.original_apartment_id) !== Number(fullUser.original_apartment_id);

        if (hasValidMutualSwap) {
          const partnerAptId = partnerUser.original_apartment_id;
          const pairCode = `DIRECT-PAIR-${Math.min(fullUser.id, partnerUser.id)}-${Math.max(fullUser.id, partnerUser.id)}`;

          const origApt = aptMap.get(fullUser.original_apartment_id);
          const assignApt = aptMap.get(partnerAptId);

          completedSwaps.push({
            id: fullUser.id,
            userId: fullUser.id,
            name: fullUser.full_name,
            userName: fullUser.full_name,
            nationalId: fullUser.national_id,
            phone: fullUser.phone,
            workplace: fullUser.workplace || '',
            randomPriorityNumber: fullUser.random_priority_number,
            originalAptId: fullUser.original_apartment_id,
            origDistrict: origApt ? origApt.district : '',
            origNeighborhood: origApt ? origApt.neighborhood : '',
            origBuilding: origApt ? origApt.building : '',
            origUnit: origApt ? origApt.unit_number : '',
            origFloorLabel: origApt ? origApt.floor_label : '',
            origNatId: origApt ? origApt.national_property_id : '',
            origAptCode: origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '',
            assignedAptId: partnerAptId,
            assignDistrict: assignApt ? assignApt.district : '',
            assignNeighborhood: assignApt ? assignApt.neighborhood : '',
            assignBuilding: assignApt ? assignApt.building : '',
            assignUnit: assignApt ? assignApt.unit_number : '',
            assignFloorLabel: assignApt ? assignApt.floor_label : '',
            assignNatId: assignApt ? assignApt.national_property_id : '',
            assignedAptCode: assignApt ? `${assignApt.district}-${assignApt.neighborhood}-ع ${assignApt.building}-و ${assignApt.unit_number}` : '',
            rankAchieved: 1,
            swapType: "DIRECT_PAIR",
            cycleId: pairCode,
            reason: "تم التوافق الودي المباشر (One-to-One) المعتمد",
            receivingFromName: partnerUser.full_name,
            cyclePartners: [{
              id: partnerUser.id,
              name: partnerUser.full_name,
              nid: partnerUser.national_id,
              phone: partnerUser.phone,
              workplace: partnerUser.workplace || ''
            }]
          });
        } else {
          // If the user selected AGREED_DIRECT without a verified registered partner and different apartment:
          // They did NOT swap on the platform. They keep their original apartment!
          const origApt = aptMap.get(fullUser.original_apartment_id);
          nonSwappers.push({
            userId: fullUser.id,
            userName: fullUser.full_name,
            nationalId: fullUser.national_id,
            phone: fullUser.phone,
            workplace: fullUser.workplace || '',
            randomPriorityNumber: fullUser.random_priority_number,
            originalAptId: fullUser.original_apartment_id,
            assignedAptId: fullUser.original_apartment_id,
            origNatId: origApt ? origApt.national_property_id : '',
            assignNatId: origApt ? origApt.national_property_id : '',
            origAptCode: origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '',
            assignedAptCode: origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '',
            rankAchieved: 0,
            swapType: "KEPT_ORIGINAL",
            reason: "اختار التوافق الودي دون تسجيل شريك تبادل معتمد بالمنصة (محتفظ بشقته الأصلية)",
            cyclePartners: []
          });
        }
      } else if (fullUser.wants_swap === 0 || fullUser.swap_status === 'KEPT_ORIGINAL' || !fullUser.preferences || fullUser.preferences.length === 0) {
        const origApt = aptMap.get(fullUser.original_apartment_id);
        const reason = (fullUser.swap_status === 'WANTS_SWAP')
          ? "معروض بالكتالوج للتواصل المباشر 1to1 (لم يسجل رغبات بالقرعة الآلية، ومحتفظ بشقته لحين التوافق)"
          : "الموظف اختار الاحتفاظ بشقته الأصلية وعدم التبديل";
        nonSwappers.push({
          userId: fullUser.id,
          userName: fullUser.full_name,
          nationalId: fullUser.national_id,
          phone: fullUser.phone,
          workplace: fullUser.workplace || '',
          randomPriorityNumber: fullUser.random_priority_number,
          originalAptId: fullUser.original_apartment_id,
          assignedAptId: fullUser.original_apartment_id,
          origNatId: origApt ? origApt.national_property_id : '',
          assignNatId: origApt ? origApt.national_property_id : '',
          origAptCode: origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '',
          assignedAptCode: origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '',
          rankAchieved: 0,
          swapType: "KEPT_ORIGINAL",
          reason: reason,
          cyclePartners: []
        });
      } else {
        const agent = {
          id: fullUser.id,
          name: fullUser.full_name,
          nationalId: fullUser.national_id,
          phone: fullUser.phone,
          workplace: fullUser.workplace || '',
          lotteryRank: fullUser.lottery_rank,
          randomPriorityNumber: fullUser.random_priority_number,
          birthDate: fullUser.birth_date,
          originalAptId: fullUser.original_apartment_id,
          originalApt: aptMap.get(fullUser.original_apartment_id),
          priorityScore: this.calculatePriorityScore(fullUser),
          preferences: fullUser.preferences.map(p => ({
            aptId: p.id,
            rank: p.rank,
            aptCode: p.code,
            nationalPropertyId: p.national_property_id,
            district: p.district,
            neighborhood: p.neighborhood,
            building: p.building,
            unit: p.unit_number
          })),
          currentPrefIndex: 0,
          assignedAptId: null,
          rankAchieved: 0,
          cycleId: null,
          swapType: null,
          cyclePartners: []
        };
        eligibleAgents.push(agent);
        aptToOwnerMap.set(agent.originalAptId, agent);
      }
    }

    // Sort by priority score descending (highest priority agent gets preference on ties)
    eligibleAgents.sort((a, b) => b.priorityScore - a.priorityScore);

    const executionCycles = [];
    let cycleCounter = 1;

    if (this.matchingMode === "max_swaps" && eligibleAgents.length > 1) {
      cycleCounter = this.runMaxSwapsMode(eligibleAgents, aptMap, completedSwaps, nonSwappers, executionCycles, cycleCounter);
    } else {
    let activeAgents = [...eligibleAgents];
    let round = 1;
    const maxRounds = 300;

    while (activeAgents.length > 0 && round <= maxRounds) {
      round++;
      const agentMap = new Map();
      activeAgents.forEach(a => agentMap.set(a.id, a));

      const pointers = new Map();

      for (const agent of activeAgents) {
        let matchedTarget = null;

        while (agent.currentPrefIndex < agent.preferences.length) {
          const desiredAptId = agent.preferences[agent.currentPrefIndex].aptId;
          const targetOwner = aptToOwnerMap.get(desiredAptId);

          if (targetOwner && agentMap.has(targetOwner.id)) {
            matchedTarget = targetOwner.id;
            break;
          } else {
            agent.currentPrefIndex++;
          }
        }

        if (matchedTarget !== null) {
          pointers.set(agent.id, matchedTarget);
        } else {
          pointers.set(agent.id, agent.id); // Points to self
        }
      }

      const foundCycles = this.findDirectedCycles(pointers, activeAgents.map(a => a.id));

      if (foundCycles.length === 0) {
        break;
      }

      let executedAnyInRound = false;
      const agentsToRemove = new Set();

      for (const cycle of foundCycles) {
        if (cycle.length === 1) {
          const aId = cycle[0];
          const agent = agentMap.get(aId);
          if (agent && !agentsToRemove.has(aId)) {
            const origApt = aptMap.get(agent.originalAptId);
            agent.assignedAptId = agent.originalAptId;
            agent.origNatId = origApt ? origApt.national_property_id : '';
            agent.assignNatId = origApt ? origApt.national_property_id : '';
            agent.origAptCode = origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '';
            agent.assignedAptCode = agent.origAptCode;
            agent.rankAchieved = 0;
            agent.swapType = "KEPT_ORIGINAL";
            agent.reason = "لم تتوفر دورة تبادل متوافقة مع الرغبات المسجلة";
            agentsToRemove.add(aId);
            nonSwappers.push(agent);
          }
        } else {
          const hasOverlap = cycle.some(id => agentsToRemove.has(id));
          if (hasOverlap) continue;

          // If cycles restricted to bilateral only
          if (!this.allowCycles && cycle.length > 2) {
            cycle.forEach(id => {
              const ag = agentMap.get(id);
              if (ag) ag.currentPrefIndex++;
            });
            continue;
          }

          if (cycle.length > this.maxCycleLength) {
            cycle.forEach(id => {
              const ag = agentMap.get(id);
              if (ag) ag.currentPrefIndex++;
            });
            continue;
          }

          const cycleId = `CYCLE-${cycleCounter++}`;
          const cycleMembersDetails = cycle.map((id, idx) => {
            const ag = agentMap.get(id);
            const nextAg = agentMap.get(cycle[(idx + 1) % cycle.length]);
            const origApt = aptMap.get(ag.originalAptId);
            const targetApt = aptMap.get(nextAg.originalAptId);
            const matchPref = ag.preferences.find(p => Number(p.aptId) === Number(nextAg.originalAptId));
            const rankAchieved = matchPref ? matchPref.rank : (ag.preferences[ag.currentPrefIndex]?.rank || 1);
            return { 
              id: ag.id, 
              name: ag.name, 
              nid: ag.nationalId, 
              phone: ag.phone, 
              workplace: ag.workplace || 'غير محدد',
              randomPriority: ag.randomPriorityNumber,
              rankAchieved: rankAchieved,
              origAptId: ag.originalAptId,
              origDistrict: origApt ? origApt.district : '',
              origNeighborhood: origApt ? origApt.neighborhood : '',
              origBuilding: origApt ? origApt.building : '',
              origUnit: origApt ? origApt.unit_number : '',
              origFloorLabel: origApt ? origApt.floor_label : '',
              origArea: origApt ? origApt.area : '',
              origNatId: origApt ? origApt.national_property_id : '',
              origAptCode: origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '',
              assignedAptId: nextAg.originalAptId,
              assignDistrict: targetApt ? targetApt.district : '',
              assignNeighborhood: targetApt ? targetApt.neighborhood : '',
              assignBuilding: targetApt ? targetApt.building : '',
              assignUnit: targetApt ? targetApt.unit_number : '',
              assignFloorLabel: targetApt ? targetApt.floor_label : '',
              assignArea: targetApt ? targetApt.area : '',
              assignNatId: targetApt ? targetApt.national_property_id : '',
              assignedAptCode: targetApt ? `${targetApt.district}-${targetApt.neighborhood}-ع ${targetApt.building}-و ${targetApt.unit_number}` : '',
              receivingFromName: nextAg.name,
              receivingFromPhone: nextAg.phone,
              receivingFromWorkplace: nextAg.workplace || ''
            };
          });

          for (let i = 0; i < cycle.length; i++) {
            const currentAgentId = cycle[i];
            const nextAgentId = cycle[(i + 1) % cycle.length];
            const prevAgentId = cycle[(i - 1 + cycle.length) % cycle.length];

            const currentAgent = agentMap.get(currentAgentId);
            const targetAgent = agentMap.get(nextAgentId);
            const prevAgent = agentMap.get(prevAgentId);

            const origApt = aptMap.get(currentAgent.originalAptId);
            const targetApt = aptMap.get(targetAgent.originalAptId);
            currentAgent.assignedAptId = targetAgent.originalAptId;
            currentAgent.assignDistrict = targetApt ? targetApt.district : '';
            currentAgent.assignNeighborhood = targetApt ? targetApt.neighborhood : '';
            currentAgent.assignBuilding = targetApt ? targetApt.building : '';
            currentAgent.assignUnit = targetApt ? targetApt.unit_number : '';
            currentAgent.assignFloorLabel = targetApt ? targetApt.floor_label : '';
            currentAgent.assignArea = targetApt ? targetApt.area : '';
            currentAgent.assignNatId = targetApt ? targetApt.national_property_id : '';
            currentAgent.assignedAptCode = targetApt ? `${targetApt.district}-${targetApt.neighborhood}-ع ${targetApt.building}-و ${targetApt.unit_number}` : '';
            currentAgent.origNatId = origApt ? origApt.national_property_id : '';
            currentAgent.origAptCode = origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '';
            const matchPref = currentAgent.preferences.find(p => Number(p.aptId) === Number(targetAgent.originalAptId));
            currentAgent.rankAchieved = matchPref ? matchPref.rank : (currentAgent.preferences[currentAgent.currentPrefIndex]?.rank || 1);
            currentAgent.swapType = cycle.length === 2 ? "DIRECT_PAIR" : (cycle.length === 3 ? "CYCLE_3" : "CYCLE_N");
            currentAgent.cycleId = cycleId;
            currentAgent.cyclePartners = cycleMembersDetails.filter(p => p.id !== currentAgent.id);
            currentAgent.allCycleMembers = cycleMembersDetails;
            currentAgent.receivingFrom = {
              id: targetAgent.id,
              name: targetAgent.name,
              phone: targetAgent.phone,
              workplace: targetAgent.workplace || 'غير محدد',
              nid: targetAgent.nationalId
            };
            currentAgent.givingTo = {
              id: prevAgent.id,
              name: prevAgent.name,
              phone: prevAgent.phone,
              workplace: prevAgent.workplace || 'غير محدد',
              nid: prevAgent.nationalId
            };
            currentAgent.receivingFromName = targetAgent.name;

            agentsToRemove.add(currentAgentId);
            completedSwaps.push(currentAgent);
            executedAnyInRound = true;
          }

          executionCycles.push({
            cycleId,
            length: cycle.length,
            type: cycle.length === 2 ? "تبادل ثنائي مباشر" : `دورة تبادل (${cycle.length} أطراف)`,
            members: cycleMembersDetails
          });
        }
      }

      if (!executedAnyInRound && agentsToRemove.size === 0) {
        break;
      }

      activeAgents = activeAgents.filter(a => !agentsToRemove.has(a.id));
    }

    for (const remaining of activeAgents) {
      const origApt = aptMap.get(remaining.originalAptId);
      remaining.assignedAptId = remaining.originalAptId;
      remaining.origNatId = origApt ? origApt.national_property_id : '';
      remaining.assignNatId = origApt ? origApt.national_property_id : '';
      remaining.origAptCode = origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '';
      remaining.assignedAptCode = remaining.origAptCode;
      remaining.rankAchieved = 0;
      remaining.swapType = "KEPT_ORIGINAL";
      remaining.reason = "انتهت خيارات الرغبات واحتفظ بالوحدة الأصلية";
      nonSwappers.push(remaining);
    }
    } // end else (ttc mode)

    // Also include confirmed direct pairs into executionCycles
    const directCyclesMap = new Map();
    completedSwaps.filter(s => s.swapType === 'DIRECT_PAIR' && s.cycleId && s.cycleId.startsWith('DIRECT-PAIR-')).forEach(s => {
      if (!directCyclesMap.has(s.cycleId)) directCyclesMap.set(s.cycleId, []);
      directCyclesMap.get(s.cycleId).push(s);
    });

    directCyclesMap.forEach((members, cycleId) => {
      executionCycles.unshift({
        cycleId,
        length: members.length,
        type: "تبادل ثنائي مباشر معتمد",
        members: members.map(m => ({
          id: m.id,
          name: m.name || m.userName,
          nid: m.nationalId,
          phone: m.phone,
          workplace: m.workplace,
          rankAchieved: m.rankAchieved || 1,
          isDirectAgreed: true,
          origDistrict: m.origDistrict,
          origNeighborhood: m.origNeighborhood,
          origBuilding: m.origBuilding,
          origUnit: m.origUnit,
          origFloorLabel: m.origFloorLabel,
          origNatId: m.origNatId,
          origAptCode: m.origAptCode,
          assignDistrict: m.assignDistrict,
          assignNeighborhood: m.assignNeighborhood,
          assignBuilding: m.assignBuilding,
          assignUnit: m.assignUnit,
          assignFloorLabel: m.assignFloorLabel,
          assignNatId: m.assignNatId,
          assignedAptCode: m.assignedAptCode
        }))
      });
    });

    const allResults = [...completedSwaps, ...nonSwappers];

    const totalSwapped = completedSwaps.filter(s => s.swapType !== "KEPT_ORIGINAL").length;
    const rank1Count = completedSwaps.filter(s => s.rankAchieved === 1).length;
    const rank2Count = completedSwaps.filter(s => s.rankAchieved === 2).length;
    const rank3Count = completedSwaps.filter(s => s.rankAchieved === 3).length;
    const rank4PlusCount = completedSwaps.filter(s => s.rankAchieved >= 4).length;
    const keptCount = allResults.filter(s => s.swapType === "KEPT_ORIGINAL").length;

    return {
      success: true,
      timestamp: new Date().toISOString(),
      priorityRule: this.priorityRule,
      matchingMode: this.matchingMode,
      totalParticipants: allResults.length,
      totalEligible: eligibleAgents.length,
      totalSwapped,
      keptOriginal: keptCount,
      satisfaction: {
        rank1Count,
        rank1Percent: totalSwapped ? Math.round((rank1Count / totalSwapped) * 100) : 0,
        rank2Count,
        rank2Percent: totalSwapped ? Math.round((rank2Count / totalSwapped) * 100) : 0,
        rank3Count,
        rank3Percent: totalSwapped ? Math.round((rank3Count / totalSwapped) * 100) : 0,
        rank4PlusCount,
        rank4PlusPercent: totalSwapped ? Math.round((rank4PlusCount / totalSwapped) * 100) : 0
      },
      cycles: executionCycles,
      results: allResults
    };
  }


  runMaxSwapsMode(eligibleAgents, aptMap, completedSwaps, nonSwappers, executionCycles, cycleCounter) {
    const n = eligibleAgents.length;
    const agentMap = new Map();
    const aptToIdx = new Map();
    eligibleAgents.forEach((a, idx) => {
      agentMap.set(a.id, a);
      aptToIdx.set(a.originalAptId, idx);
    });

    const nextArr = new Int32Array(n).fill(-1);

    if (!this.allowCycles) {
      // Bilateral 2-way only: greedy max-weight mutual pairing
      const mutualPairs = [];
      const seen = new Set();
      for (let i = 0; i < n; i++) {
        for (const pA of eligibleAgents[i].preferences) {
          const j = aptToIdx.get(pA.aptId);
          if (j === undefined || j === i) continue;
          const key = i < j ? `${i}-${j}` : `${j}-${i}`;
          if (seen.has(key)) continue;
          const pB = eligibleAgents[j].preferences.find(p => Number(p.aptId) === Number(eligibleAgents[i].originalAptId));
          if (pB) {
            seen.add(key);
            mutualPairs.push({ i, j, weight: 20000 - (pA.rank + pB.rank) * 100 + ((2 * n - i - j) / (2 * n)) });
          }
        }
      }
      mutualPairs.sort((a, b) => b.weight - a.weight);
      const used = new Uint8Array(n);
      for (const pair of mutualPairs) {
        if (!used[pair.i] && !used[pair.j]) {
          used[pair.i] = 1;
          used[pair.j] = 1;
          nextArr[pair.i] = pair.j;
          nextArr[pair.j] = pair.i;
        }
      }
      for (let i = 0; i < n; i++) {
        if (nextArr[i] === -1) nextArr[i] = i;
      }
    } else {
      // Global Min-Cost Max-Flow across all 20 preferences
      const SRC = 2 * n;
      const SNK = 2 * n + 1;
      const V = 2 * n + 2;
      const adj = Array.from({ length: V }, () => []);

      function addEdge(u, v, cap, cost) {
        adj[u].push({ to: v, cap, cost, rev: adj[v].length });
        adj[v].push({ to: u, cap: 0, cost: -cost, rev: adj[u].length - 1 });
      }

      for (let i = 0; i < n; i++) {
        addEdge(SRC, i, 1, 0);
        addEdge(n + i, SNK, 1, 0);
        addEdge(i, n + i, 1, 0); // keep original

        const bonus = Math.floor(((n - i) / n) * 500);
        const seenTargets = new Set();
        for (const pref of eligibleAgents[i].preferences) {
          const j = aptToIdx.get(pref.aptId);
          if (j !== undefined && j !== i && !seenTargets.has(j)) {
            seenTargets.add(j);
            const cost = -1000000 + (pref.rank * 1000) - bonus;
            addEdge(i, n + j, 1, cost);
          }
        }
      }

      const INF = 1e15;
      let totalFlow = 0;
      while (totalFlow < n) {
        const dist = new Float64Array(V).fill(INF);
        const parentV = new Int32Array(V).fill(-1);
        const parentE = new Int32Array(V).fill(-1);
        const inQueue = new Uint8Array(V);

        dist[SRC] = 0;
        const queue = [SRC];
        inQueue[SRC] = 1;
        let head = 0;

        while (head < queue.length) {
          const u = queue[head++];
          inQueue[u] = 0;
          const edges = adj[u];
          for (let ei = 0; ei < edges.length; ei++) {
            const e = edges[ei];
            if (e.cap > 0 && dist[u] + e.cost < dist[e.to]) {
              dist[e.to] = dist[u] + e.cost;
              parentV[e.to] = u;
              parentE[e.to] = ei;
              if (!inQueue[e.to]) {
                queue.push(e.to);
                inQueue[e.to] = 1;
              }
            }
          }
        }

        if (dist[SNK] >= INF / 2) break;
        let v = SNK;
        while (v !== SRC) {
          const u = parentV[v];
          const ei = parentE[v];
          adj[u][ei].cap -= 1;
          adj[v][adj[u][ei].rev].cap += 1;
          v = u;
        }
        totalFlow += 1;
      }

      for (let i = 0; i < n; i++) {
        nextArr[i] = i;
        for (const e of adj[i]) {
          if (e.to >= n && e.to < 2 * n && e.cap === 0) {
            nextArr[i] = e.to - n;
            break;
          }
        }
      }

      // 2-opt split for overly long cycles while keeping 100% of swappers
      this.splitLongCycles(nextArr, eligibleAgents, aptToIdx, 8);
    }

    // Decompose permutation into cycles & self-loops
    const visited = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (visited[i]) continue;
      const cycleIndices = [];
      let curr = i;
      while (!visited[curr]) {
        visited[curr] = 1;
        cycleIndices.push(curr);
        curr = nextArr[curr];
      }

      if (cycleIndices.length === 1) {
        const agent = eligibleAgents[cycleIndices[0]];
        const origApt = aptMap.get(agent.originalAptId);
        agent.assignedAptId = agent.originalAptId;
        agent.origNatId = origApt ? origApt.national_property_id : '';
        agent.assignNatId = origApt ? origApt.national_property_id : '';
        agent.origAptCode = origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '';
        agent.assignedAptCode = agent.origAptCode;
        agent.rankAchieved = 0;
        agent.swapType = "KEPT_ORIGINAL";
        agent.reason = "لم تتوفر دورة تبادل متوافقة مع الرغبات المسجلة";
        nonSwappers.push(agent);
      } else {
        const cycleIds = cycleIndices.map(idx => eligibleAgents[idx].id);
        const cycleId = `CYCLE-${cycleCounter++}`;
        const cycleMembersDetails = cycleIds.map((id, idx) => {
          const ag = agentMap.get(id);
          const nextAg = agentMap.get(cycleIds[(idx + 1) % cycleIds.length]);
          const origApt = aptMap.get(ag.originalAptId);
          const targetApt = aptMap.get(nextAg.originalAptId);
          const matchPref = ag.preferences.find(p => Number(p.aptId) === Number(nextAg.originalAptId));
          const rankAchieved = matchPref ? matchPref.rank : 1;
          return {
            id: ag.id, name: ag.name, nid: ag.nationalId, phone: ag.phone,
            workplace: ag.workplace || 'غير محدد', randomPriority: ag.randomPriorityNumber,
            rankAchieved, origAptId: ag.originalAptId,
            origDistrict: origApt ? origApt.district : '', origNeighborhood: origApt ? origApt.neighborhood : '',
            origBuilding: origApt ? origApt.building : '', origUnit: origApt ? origApt.unit_number : '',
            origFloorLabel: origApt ? origApt.floor_label : '', origArea: origApt ? origApt.area : '',
            origNatId: origApt ? origApt.national_property_id : '',
            origAptCode: origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '',
            assignedAptId: nextAg.originalAptId,
            assignDistrict: targetApt ? targetApt.district : '', assignNeighborhood: targetApt ? targetApt.neighborhood : '',
            assignBuilding: targetApt ? targetApt.building : '', assignUnit: targetApt ? targetApt.unit_number : '',
            assignFloorLabel: targetApt ? targetApt.floor_label : '', assignArea: targetApt ? targetApt.area : '',
            assignNatId: targetApt ? targetApt.national_property_id : '',
            assignedAptCode: targetApt ? `${targetApt.district}-${targetApt.neighborhood}-ع ${targetApt.building}-و ${targetApt.unit_number}` : '',
            receivingFromName: nextAg.name, receivingFromPhone: nextAg.phone, receivingFromWorkplace: nextAg.workplace || ''
          };
        });

        for (let k = 0; k < cycleIds.length; k++) {
          const currentAgent = agentMap.get(cycleIds[k]);
          const targetAgent = agentMap.get(cycleIds[(k + 1) % cycleIds.length]);
          const prevAgent = agentMap.get(cycleIds[(k - 1 + cycleIds.length) % cycleIds.length]);
          const origApt = aptMap.get(currentAgent.originalAptId);
          const targetApt = aptMap.get(targetAgent.originalAptId);
          const matchPref = currentAgent.preferences.find(p => Number(p.aptId) === Number(targetAgent.originalAptId));

          currentAgent.assignedAptId = targetAgent.originalAptId;
          currentAgent.assignDistrict = targetApt ? targetApt.district : '';
          currentAgent.assignNeighborhood = targetApt ? targetApt.neighborhood : '';
          currentAgent.assignBuilding = targetApt ? targetApt.building : '';
          currentAgent.assignUnit = targetApt ? targetApt.unit_number : '';
          currentAgent.assignFloorLabel = targetApt ? targetApt.floor_label : '';
          currentAgent.assignArea = targetApt ? targetApt.area : '';
          currentAgent.assignNatId = targetApt ? targetApt.national_property_id : '';
          currentAgent.assignedAptCode = targetApt ? `${targetApt.district}-${targetApt.neighborhood}-ع ${targetApt.building}-و ${targetApt.unit_number}` : '';
          currentAgent.origNatId = origApt ? origApt.national_property_id : '';
          currentAgent.origAptCode = origApt ? `${origApt.district}-${origApt.neighborhood}-ع ${origApt.building}-و ${origApt.unit_number}` : '';
          currentAgent.rankAchieved = matchPref ? matchPref.rank : 1;
          currentAgent.swapType = cycleIds.length === 2 ? "DIRECT_PAIR" : (cycleIds.length === 3 ? "CYCLE_3" : "CYCLE_N");
          currentAgent.cycleId = cycleId;
          currentAgent.cyclePartners = cycleMembersDetails.filter(p => p.id !== currentAgent.id);
          currentAgent.allCycleMembers = cycleMembersDetails;
          currentAgent.receivingFrom = { id: targetAgent.id, name: targetAgent.name, phone: targetAgent.phone, workplace: targetAgent.workplace || 'غير محدد', nid: targetAgent.nationalId };
          currentAgent.givingTo = { id: prevAgent.id, name: prevAgent.name, phone: prevAgent.phone, workplace: prevAgent.workplace || 'غير محدد', nid: prevAgent.nationalId };
          currentAgent.receivingFromName = targetAgent.name;
          completedSwaps.push(currentAgent);
        }

        executionCycles.push({
          cycleId,
          length: cycleIds.length,
          type: cycleIds.length === 2 ? "تبادل ثنائي مباشر" : `دورة تبادل (${cycleIds.length} أطراف)`,
          members: cycleMembersDetails
        });
      }
    }
    return cycleCounter;
  }

  splitLongCycles(nextArr, agents, aptToIdx, maxLen = 8) {
    const n = agents.length;
    const prefRank = Array.from({ length: n }, () => new Map());
    for (let i = 0; i < n; i++) {
      for (const p of agents[i].preferences) {
        const j = aptToIdx.get(p.aptId);
        if (j !== undefined && j !== i) prefRank[i].set(j, p.rank);
      }
    }

    let improved = true;
    let guard = 0;
    while (improved && guard++ < 500) {
      improved = false;
      const visited = new Uint8Array(n);
      for (let start = 0; start < n; start++) {
        if (visited[start]) continue;
        const cycle = [];
        let curr = start;
        while (!visited[curr]) {
          visited[curr] = 1;
          cycle.push(curr);
          curr = nextArr[curr];
        }
        if (cycle.length <= maxLen) continue;

        const L = cycle.length;
        let bestSwap = null;
        let bestScore = Infinity;

        for (let a = 0; a < L; a++) {
          const u = cycle[a];
          const uNext = cycle[(a + 1) % L];
          for (let b = a + 2; b < L; b++) {
            if (a === 0 && b === L - 1) continue;
            const v = cycle[b];
            const vNext = cycle[(b + 1) % L];
            const r1 = prefRank[u].get(vNext);
            const r2 = prefRank[v].get(uNext);
            if (r1 && r2) {
              const len1 = b - a;
              const len2 = L - len1;
              const score = (r1 + r2) + (Math.abs(len1 - len2) * 0.01);
              if (score < bestScore) {
                bestScore = score;
                bestSwap = { u, vNext, v, uNext };
              }
            }
          }
        }

        if (bestSwap) {
          nextArr[bestSwap.u] = bestSwap.vNext;
          nextArr[bestSwap.v] = bestSwap.uNext;
          improved = true;
          break;
        }
      }
    }
  }

  findDirectedCycles(pointers, nodeIds) {
    const visited = new Set();
    const cycles = [];

    for (const startNode of nodeIds) {
      if (visited.has(startNode)) continue;

      const path = [];
      const inPath = new Set();
      let curr = startNode;

      while (curr !== undefined && !visited.has(curr)) {
        visited.add(curr);
        path.push(curr);
        inPath.add(curr);

        const next = pointers.get(curr);
        if (next === undefined) break;

        if (inPath.has(next)) {
          const cycleStartIdx = path.indexOf(next);
          const cycle = path.slice(cycleStartIdx);
          cycles.push(cycle);
          break;
        }

        curr = next;
      }
    }

    return cycles;
  }

  saveToDatabase(matchingResult) {
    const { priorityRule, totalSwapped, totalParticipants, results } = matchingResult;

    const runRes = db.db.prepare(`
      INSERT INTO swap_runs (run_timestamp, priority_rule, total_swapped, total_participants, is_published)
      VALUES (?, ?, ?, ?, 0)
    `).run(new Date().toISOString(), priorityRule, totalSwapped, totalParticipants);

    const runId = Number(runRes.lastInsertRowid);

    const insertRes = db.db.prepare(`
      INSERT INTO swap_results (run_id, user_id, original_apartment_id, orig_national_property_id, assigned_apartment_id, assign_national_property_id, rank_achieved, random_priority_number, swap_type, cycle_id)
      VALUES (?, ?, ?, (SELECT national_property_id FROM apartments WHERE id = ?), ?, (SELECT national_property_id FROM apartments WHERE id = ?), ?, ?, ?, ?)
    `);

    for (const r of results) {
      insertRes.run(
        runId,
        r.id || r.userId,
        r.originalAptId,
        r.originalAptId,
        r.assignedAptId,
        r.assignedAptId,
        r.rankAchieved || 0,
        r.randomPriorityNumber || null,
        r.swapType || "KEPT_ORIGINAL",
        r.cycleId || null
      );
    }

    return runId;
  }

  findNearMissOpportunities(limit = 100) {
    const users = db.db.prepare(`
      SELECT u.id, u.full_name, u.national_id, u.phone, u.workplace, u.swap_status, u.original_apartment_id,
             u.target_district, u.target_floor, u.target_area,
             a.code as apt_code, a.district as apt_district, a.neighborhood as apt_neighborhood,
             a.building as apt_bld, a.unit_number as apt_unit, a.floor_label as apt_floor, a.area as apt_area,
             a.meter_price as apt_price, a.total_price as apt_total_price, a.national_property_id as apt_nat_id
      FROM users u
      JOIN apartments a ON u.original_apartment_id = a.id
      WHERE u.swap_status = 'WANTS_SWAP'
    `).all();

    const userMap = new Map();
    const aptToUser = new Map();
    users.forEach(u => {
      userMap.set(u.id, u);
      aptToUser.set(u.original_apartment_id, u);
    });

    const allPrefs = db.db.prepare(`
      SELECT user_id, apartment_id, rank
      FROM preferences
      ORDER BY user_id, rank ASC
    `).all();

    const userPrefsMap = new Map();
    allPrefs.forEach(p => {
      if (!userPrefsMap.has(p.user_id)) userPrefsMap.set(p.user_id, []);
      userPrefsMap.get(p.user_id).push(p);
    });

    // 1. Mutual in Preferences (Rank adjustment unlocks immediate swap)
    const mutualInPrefs = [];
    const seenPairs = new Set();

    for (const [userIdA, prefsA] of userPrefsMap.entries()) {
      const userA = userMap.get(userIdA);
      if (!userA) continue;

      for (const pA of prefsA) {
        const userB = aptToUser.get(pA.apartment_id);
        if (!userB || userB.id === userA.id) continue;

        const key = [userA.id, userB.id].sort().join('-');
        if (seenPairs.has(key)) continue;

        const prefsB = userPrefsMap.get(userB.id) || [];
        const pB = prefsB.find(p => p.apartment_id === userA.original_apartment_id);

        if (pB) {
          seenPairs.add(key);
          mutualInPrefs.push({
            type: 'MUTUAL_IN_PREFERENCES',
            userA: {
              id: userA.id,
              name: userA.full_name,
              phone: userA.phone,
              workplace: userA.workplace,
              national_id: userA.national_id,
              rankForB: pA.rank,
              apt: {
                id: userA.original_apartment_id,
                code: userA.apt_code,
                district: userA.apt_district,
                neighborhood: userA.apt_neighborhood,
                building: userA.apt_bld,
                unit: userA.apt_unit,
                floor: userA.apt_floor,
                area: userA.apt_area,
                price: userA.apt_price,
                total_price: userA.apt_total_price,
                nat_id: userA.apt_nat_id
              }
            },
            userB: {
              id: userB.id,
              name: userB.full_name,
              phone: userB.phone,
              workplace: userB.workplace,
              national_id: userB.national_id,
              rankForA: pB.rank,
              apt: {
                id: userB.original_apartment_id,
                code: userB.apt_code,
                district: userB.apt_district,
                neighborhood: userB.apt_neighborhood,
                building: userB.apt_bld,
                unit: userB.apt_unit,
                floor: userB.apt_floor,
                area: userB.apt_area,
                price: userB.apt_price,
                total_price: userB.apt_total_price,
                nat_id: userB.apt_nat_id
              }
            },
            combinedRank: pA.rank + pB.rank,
            recommendation: `توافق متبادل مسجل بالفعل! الزميل (${userA.full_name}) اختار شقة زميله بالرغبة #${pA.rank}، والزميل (${userB.full_name}) اختار شقة زميله بالرغبة #${pB.rank}. يمكن للطرفين إتمام تبادل ثنائي فوري معتمد.`
          });
        }
      }
    }

    mutualInPrefs.sort((a, b) => a.combinedRank - b.combinedRank);

    // 2. Rank-1 Direct Desires (A wants B at Rank 1, B has not added A yet)
    const rank1Desires = [];
    for (const [userIdA, prefsA] of userPrefsMap.entries()) {
      const userA = userMap.get(userIdA);
      if (!userA || prefsA.length === 0) continue;

      const topPref = prefsA[0]; // Rank 1
      if (topPref.rank !== 1) continue;

      const userB = aptToUser.get(topPref.apartment_id);
      if (!userB || userB.id === userA.id) continue;

      const prefsB = userPrefsMap.get(userB.id) || [];
      const bHasA = prefsB.some(p => p.apartment_id === userA.original_apartment_id);

      if (!bHasA) {
        let matchesB = true;
        if (userB.target_district && userB.target_district !== 'ANY' && userB.target_district !== userA.apt_district) {
          matchesB = false;
        }

        rank1Desires.push({
          type: 'RANK_1_OPPORTUNITY',
          proposer: {
            id: userA.id,
            name: userA.full_name,
            phone: userA.phone,
            workplace: userA.workplace,
            national_id: userA.national_id,
            apt: {
              id: userA.original_apartment_id,
              code: userA.apt_code,
              district: userA.apt_district,
              neighborhood: userA.apt_neighborhood,
              building: userA.apt_bld,
              unit: userA.apt_unit,
              floor: userA.apt_floor,
              area: userA.apt_area,
              nat_id: userA.apt_nat_id
            }
          },
          targetColleague: {
            id: userB.id,
            name: userB.full_name,
            phone: userB.phone,
            workplace: userB.workplace,
            national_id: userB.national_id,
            apt: {
              id: userB.original_apartment_id,
              code: userB.apt_code,
              district: userB.apt_district,
              neighborhood: userB.apt_neighborhood,
              building: userB.apt_bld,
              unit: userB.apt_unit,
              floor: userB.apt_floor,
              area: userB.apt_area,
              nat_id: userB.apt_nat_id
            }
          },
          matchesCriteria: matchesB,
          recommendation: `الموظف (${userA.full_name}) اختار شقة الزميل (${userB.full_name}) كرغبة أولى (#1). إذا قام الزميل (${userB.full_name}) بإضافة شقة زميله، يُقفل التبادل فوراً.`
        });
      }
    }

    // 3. 3-Way Chains: A -> B -> C where C adding A closes the cycle
    const threeWayNearMisses = [];
    const seenTriplets = new Set();

    for (const [userIdA, prefsA] of userPrefsMap.entries()) {
      const userA = userMap.get(userIdA);
      if (!userA) continue;

      for (const pA of prefsA.slice(0, 3)) { // top 3 ranks
        const userB = aptToUser.get(pA.apartment_id);
        if (!userB || userB.id === userA.id) continue;

        const prefsB = userPrefsMap.get(userB.id) || [];
        for (const pB of prefsB.slice(0, 3)) { // top 3 ranks
          const userC = aptToUser.get(pB.apartment_id);
          if (!userC || userC.id === userA.id || userC.id === userB.id) continue;

          const tripKey = [userA.id, userB.id, userC.id].sort().join('-');
          if (seenTriplets.has(tripKey)) continue;

          const prefsC = userPrefsMap.get(userC.id) || [];
          const cHasA = prefsC.some(p => p.apartment_id === userA.original_apartment_id);

          if (!cHasA) {
            seenTriplets.add(tripKey);
            threeWayNearMisses.push({
              type: 'THREE_WAY_NEAR_MISS',
              userA: { name: userA.full_name, phone: userA.phone, workplace: userA.workplace, rankForB: pA.rank },
              userB: { name: userB.full_name, phone: userB.phone, workplace: userB.workplace, rankForC: pB.rank },
              bottleneckUserC: {
                id: userC.id,
                name: userC.full_name,
                phone: userC.phone,
                workplace: userC.workplace,
                national_id: userC.national_id
              },
              missingApartment: {
                ownerName: userA.full_name,
                id: userA.original_apartment_id,
                code: userA.apt_code,
                district: userA.apt_district,
                neighborhood: userA.apt_neighborhood,
                building: userA.apt_bld,
                unit: userA.apt_unit,
                floor: userA.apt_floor,
                area: userA.apt_area,
                nat_id: userA.apt_nat_id
              },
              recommendation: `سلسلة ثلاثية وشيكة: (${userA.full_name}) يريد شقة (${userB.full_name})، و(${userB.full_name}) يريد شقة (${userC.full_name}). العقبة الوحيدة هي الزميل (${userC.full_name})؛ إذا أضاف شقة (${userA.full_name})، تُقفل الدورة فوراً ويحصل ثلاثتهم على شققهم!`
            });

            if (threeWayNearMisses.length >= (limit || 100)) break;
          }
        }
        if (threeWayNearMisses.length >= (limit || 100)) break;
      }
    }

    return {
      summary: {
        totalParticipants: users.length,
        mutualInPrefsCount: mutualInPrefs.length,
        rank1DesiresCount: rank1Desires.length,
        threeWayNearMissesCount: threeWayNearMisses.length
      },
      mutualInPrefs: mutualInPrefs.slice(0, limit || 100),
      rank1Desires: rank1Desires.slice(0, limit || 100),
      threeWayNearMisses: threeWayNearMisses.slice(0, limit || 100)
    };
  }

}

module.exports = HousingMatchingEngine;
