/* global window */
(function () {
  function esc(val) {
    return String(val === undefined || val === null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pct(num) {
    if (num === undefined || num === null || Number.isNaN(Number(num))) return 'N/A';
    return `${(Number(num) * 100).toFixed(1)}%`;
  }

  function findStepEvent(events, stepName, fallbackStep) {
    const list = Array.isArray(events) ? events : [];
    let found = null;
    for (const e of list) {
      if (e.step === stepName) found = e;
    }
    if (!found && fallbackStep) {
      for (const e of list) {
        if (e.step === fallbackStep) found = e;
      }
    }
    return found;
  }

  function findLatestRagEvent(events, scope) {
    const list = Array.isArray(events) ? events : [];
    let best = null;
    for (const e of list) {
      if (e.ragScope === scope || (scope === 'planning' && e.step === 'rag-plan-query') || (scope === 'automation' && e.step === 'corpus-query' && e.ragHits !== undefined)) {
        best = e;
      }
    }
    return best;
  }

  const PHASE_BADGE_LABELS = {
    'p0-4': 'P0–4 Core',
    p5: 'P5 Index/Vec',
    p6: 'P6 Hybrid RAG',
    p7: 'P7 Eval/Gate',
    p8: 'P8 Gov/Bandit',
    p9: 'P9 Auth/Shard',
    p10: 'P10 Jenkins CI'
  };

  /**
   * 6 Chronological Swimlanes matching actual qa-orchestrator-agent execution order:
   *   1. BRANCH -> 2. DEFINE -> 3. MANUAL_QA -> 4. BUILD -> 5. VERIFY -> 6. SHIP & CI
   * Each step carries:
   *   - phase tags (for badge rendering & Phase Filter highlighting)
   *   - dynamic `liveSummary(state, ev)` high-level output snippet shown right on the card
   *   - optional clickable `subBoxes(state, ev)` micro-boxes inside the card
   *   - optional `deriveStatus(state, ev, stepMap)` for conditional/gate/downstream CI boxes
   */
  const SWIMLANE_SCHEMA = [
    {
      stage: 'BRANCH',
      title: '1. BRANCH (git-agent)',
      steps: [
        {
          step: 'branch-create',
          label: 'Safe Branch Creation (CB)',
          agent: 'git-agent',
          phases: ['p0-4'],
          liveSummary: (state, ev) => {
            const br = ev?.branch || state.selectedTicket?.branch || state.gitInfo?.branch || 'pending';
            return ev ? `Branch: ${br} (protected main guarded)` : `Checks branch ≠ main & creates ticket branch`;
          },
          subBoxes: (state, ev) => [
            {
              id: 'sub-branch-guard',
              title: 'Branch Safety Guard',
              metric: (ev?.branch || state.selectedTicket?.branch) !== 'main' ? '≠ main ✓' : 'checking',
              status: ev ? ev.status : 'waiting',
              phases: ['p0-4']
            }
          ]
        }
      ]
    },
    {
      stage: 'DEFINE',
      title: '2. DEFINE (plan-agent)',
      steps: [
        {
          step: 'jira-fetch',
          label: 'Jira Fetch & Story Analysis',
          agent: 'plan-agent',
          phases: ['p0-4'],
          liveSummary: (state, ev) => {
            const sub = state.phaseEngine?.phase6?.ticketGraphSlice?.subtasks?.[0];
            return ev
              ? `Fetched ${state.selectedTicket.ticket} ACs${sub ? ` • Sub-task ${sub}` : ''}`
              : 'Fetches parent story, ACs & sub-tasks via Atlassian MCP';
          }
        },
        {
          step: 'rag-plan-query',
          fallbackStep: 'blueprint-read',
          label: 'Plan-Scoped Hybrid RAG',
          agent: 'plan-agent',
          phases: ['p5', 'p6'],
          ragBadge: '🧠 RAG • --scope planning',
          liveSummary: (state, ev) => {
            const ragEv = findLatestRagEvent(state.events, 'planning') || ev;
            const p5 = state.phaseEngine?.phase5;
            if (ragEv && ragEv.ragHits !== undefined) {
              return `${ragEv.ragHits} grounded hits • ABSTAIN=${ragEv.ragAbstain ? 'true' : 'false'} • 0 code leaks`;
            }
            return `Jira (${p5?.corpora?.jira?.chunks || 0}) + Docs (${p5?.corpora?.docs?.chunks || 0}) • Code blocked`;
          },
          subBoxes: (state, ev) => {
            const ragEv = findLatestRagEvent(state.events, 'planning') || ev;
            const p5 = state.phaseEngine?.phase5;
            const p6 = state.phaseEngine?.phase6;
            const st = ragEv ? ragEv.status : 'waiting';
            const vocab = (p5?.corpora?.jira?.bm25Vocab || 0) + (p5?.corpora?.docs?.bm25Vocab || 0);
            return [
              {
                id: 'sub-plan-bm25',
                title: 'BM25F Lexical Rank',
                metric: `${vocab.toLocaleString()} terms`,
                status: st,
                phases: ['p5']
              },
              {
                id: 'sub-plan-vectors',
                title: 'ONNX int8 Vectors',
                metric: `bge-small 384d`,
                status: st,
                phases: ['p5']
              },
              {
                id: 'sub-plan-graph',
                title: 'Tickets Graph (0 Leaks)',
                metric: `${p6?.ticketsGraph?.totalNodes || 0}n / ${p6?.ticketsGraph?.totalEdges || 0}e`,
                status: st,
                phases: ['p6']
              },
              {
                id: 'sub-plan-rerank',
                title: 'RRF k=60 + CE Rerank',
                metric: ragEv?.ragHits !== undefined ? `${ragEv.ragHits} hits • ${ragEv.ragAbstain ? 'ABSTAIN' : 'OK'}` : 'ms-marco + ABSTAIN',
                status: st,
                tone: ragEv?.ragAbstain ? 'warn' : st === 'passed' ? 'pass' : '',
                phases: ['p6']
              }
            ];
          }
        },
        {
          step: 'explorer-check',
          label: 'Explorer Fallback (Read-Only)',
          agent: 'explorer-agent',
          phases: ['p7'],
          deriveStatus: (state, ev, stepMap) => {
            if (ev) return ev.status;
            const ragEv = findLatestRagEvent(state.events, 'planning') || stepMap['rag-plan-query'] || stepMap['blueprint-read'];
            if (!ragEv) return 'waiting';
            return ragEv.ragAbstain ? 'in_progress' : 'skipped';
          },
          liveSummary: (state, ev) => {
            const expCount = state.phaseEngine?.phase7?.explorations?.count || 0;
            const ragEv = findLatestRagEvent(state.events, 'planning');
            if (ev) return ev.message || 'Read-only live exploration saved';
            if (ragEv && !ragEv.ragAbstain) {
              return `Standby (RAG Grounded) • ${expCount} exploration report${expCount === 1 ? '' : 's'} indexed`;
            }
            return `Triggers on ABSTAIN • Read-only staging probe + Evidence Tiers`;
          }
        },
        {
          step: 'testcase-design',
          label: 'Blueprint & Test Case Design',
          agent: 'plan-agent',
          phases: ['p0-4'],
          liveSummary: (state, ev) => {
            const tp = state.phaseEngine?.ticketArtifacts?.testPlan;
            if (tp && tp.scenarioCount > 0) {
              return `${tp.scenarioCount} scenarios designed (EP/BVA/State) • Blueprint grounded`;
            }
            return ev?.message || 'Designs Positive, Negative & BVA test cases from Blueprint';
          }
        },
        {
          step: 'subtask-sync',
          label: 'Jira Sub-task & Corpus 1+2 Sync',
          agent: 'plan-agent',
          phases: ['p0-4', 'p5'],
          ragBadge: '🔄 Jira Cache + index:sync',
          liveSummary: (state, ev) => {
            const sub = state.phaseEngine?.phase6?.ticketGraphSlice?.subtasks?.[0];
            return ev
              ? `Synced ${sub || 'QA Sub-task'} + test-plans/${state.selectedTicket.ticket}.md`
              : 'Creates/updates Jira sub-task, test-plans/ & Corpus 1+2';
          }
        }
      ]
    },
    {
      stage: 'MANUAL_QA',
      title: '3. MANUAL QA (manual-qa-agent)',
      steps: [
        {
          step: 'staging-check',
          label: 'Render Staging & Rule 0 DB Guard',
          agent: 'manual-qa-agent',
          phases: ['p0-4', 'p8'],
          deriveStatus: (state, ev, stepMap) => {
            if (ev) return ev.status;
            if (stepMap['manual-exec']) return stepMap['manual-exec'].status;
            return 'waiting';
          },
          liveSummary: (state, ev) => {
            if (ev) return ev.message || 'Render staging online • Neon PostgreSQL READ-ONLY';
            return 'Wakes Render staging + enforces Rule 0 SELECT-only DB';
          }
        },
        {
          step: 'manual-exec',
          label: 'Live Chrome Manual QA',
          agent: 'manual-qa-agent',
          phases: ['p0-4'],
          liveSummary: (state, ev) => {
            const mr = state.phaseEngine?.ticketArtifacts?.manualReport;
            if (mr) return `Chrome Verdict: ${mr.verdict}${mr.passedRatio ? ` (${mr.passedRatio})` : ''} • UI/API cleanup`;
            return ev?.message || 'Executes all Jira TCs live in visible Chrome (halts on bug)';
          }
        },
        {
          step: 'findings-sync',
          label: 'Ground-Truth Report Sync',
          agent: 'manual-qa-agent',
          phases: ['p0-4', 'p5'],
          liveSummary: (state, ev) => {
            const mr = state.phaseEngine?.ticketArtifacts?.manualReport;
            return mr ? `Saved ${mr.file} → feeds script-agent` : ev?.message || 'Saves verified DOM/API ground truth to test-plans/';
          }
        }
      ]
    },
    {
      stage: 'BUILD',
      title: '4. BUILD (script-agent)',
      steps: [
        {
          step: 'corpus-query',
          label: 'Script-Scoped Hybrid RAG',
          agent: 'script-agent',
          phases: ['p5', 'p6'],
          ragBadge: '🧠 RAG • --scope automation',
          liveSummary: (state, ev) => {
            const ragEv = findLatestRagEvent(state.events, 'automation');
            const reused = state.selectedTicket?.reusedMethods || 0;
            const dry = state.selectedTicket?.dryReusePct || 0;
            if (ragEv || ev) {
              return `${ragEv?.ragHits ?? 12} hits • Reused ${reused} methods (${dry}% DRY) • 0 full-file reads`;
            }
            return 'AST Code + Gotchas + Structural Graph + Dup check ≥0.85';
          },
          subBoxes: (state, ev) => {
            const ragEv = findLatestRagEvent(state.events, 'automation') || ev;
            const p5 = state.phaseEngine?.phase5;
            const p6 = state.phaseEngine?.phase6;
            const p10 = state.phaseEngine?.phase10;
            const st = ragEv ? ragEv.status : 'waiting';
            return [
              {
                id: 'sub-auto-bm25',
                title: 'TS AST + BM25F',
                metric: `${p5?.corpora?.code?.chunks || 0} chunks`,
                status: st,
                phases: ['p5']
              },
              {
                id: 'sub-auto-vectors',
                title: 'code.i8 + Dup Guard',
                metric: `cos ≥ 0.85 • ${ragEv?.ragDuplicates ?? 0} dups`,
                status: st,
                phases: ['p5', 'p6']
              },
              {
                id: 'sub-auto-graph',
                title: 'Structural Graph & Impact',
                metric: `${p6?.structuralGraph?.totalNodes || 0}n • ${p10?.prImpact?.totalAffected || 0} affected`,
                status: st,
                phases: ['p6']
              },
              {
                id: 'sub-auto-rerank',
                title: 'RRF + CE Rerank ([L-L])',
                metric: ragEv?.ragHits !== undefined ? `${ragEv.ragHits} hits` : 'ms-marco CE',
                status: st,
                tone: st === 'passed' ? 'pass' : '',
                phases: ['p6']
              }
            ];
          }
        },
        {
          step: 'gotchas-check',
          label: 'Gotchas & Selector Bandit',
          agent: 'script-agent',
          phases: ['p0-4', 'p8'],
          liveSummary: (state) => {
            const gCount = state.architecture?.gotchasItems?.length || 0;
            const b = state.intelligence?.selectorBandit || {};
            return `${gCount} DOM gotchas • Bandit: ${b.rockSolidCount || 0} rock-solid / ${b.fragileCount || 0} fragile`;
          },
          subBoxes: (state, ev) => {
            const b = state.intelligence?.selectorBandit || {};
            const st = ev ? ev.status : 'waiting';
            return [
              {
                id: 'sub-selector-bandit',
                title: 'Selector Bandit (Beta-Binomial)',
                metric: `${b.uniqueSelectors || 0} loc • ${b.overallReliabilityPct ?? 100}%`,
                status: st === 'waiting' ? 'ready' : st,
                tone: (b.fragileCount || 0) > 0 ? 'warn' : 'pass',
                phases: ['p8']
              }
            ];
          }
        },
        {
          step: 'code-author',
          label: 'Triage, POM, apiSeeder & Spec',
          agent: 'script-agent',
          phases: ['p0-4', 'p8', 'p9'],
          liveSummary: (state, ev) => {
            const p8 = state.phaseEngine?.phase8;
            const tm = state.phaseEngine?.phase9?.tagMatrix;
            return ev
              ? `Lean spec + PO authored • ${p8?.apiModules?.length || 5} api/ modules • ${tm?.moduleTaggedSpecs || 0}/${tm?.totalSpecs || 0} @module`
              : 'Triages TCs, reuses POs/apiSeeder, applies @module:* tags';
          },
          subBoxes: (state, ev) => {
            const p8 = state.phaseEngine?.phase8;
            const tm = state.phaseEngine?.phase9?.tagMatrix;
            const st = ev ? ev.status : 'waiting';
            return [
              {
                id: 'sub-api-seeder',
                title: 'Hybrid apiSeeder + LIFO Cleanup',
                metric: `${p8?.apiModules?.length || 5} api/ • Rule 0`,
                status: st === 'waiting' ? 'ready' : st,
                phases: ['p8']
              },
              {
                id: 'sub-tag-matrix',
                title: 'Tag Matrix (@module / @critical)',
                metric: tm ? `${tm.moduleTaggedSpecs}/${tm.totalSpecs} ${tm.compliant ? '✓' : '!'}` : 'tags:audit',
                status: tm?.compliant ? 'passed' : st,
                tone: tm?.compliant ? 'pass' : 'warn',
                phases: ['p9']
              }
            ];
          }
        }
      ]
    },
    {
      stage: 'VERIFY',
      title: '5. VERIFY, HEAL & GATE',
      steps: [
        {
          step: 'playwright-run',
          label: 'Auth Setup & Playwright Suite',
          agent: 'script-agent',
          phases: ['p0-4', 'p8', 'p9'],
          liveSummary: (state, ev) => {
            const t = state.selectedTicket;
            if (ev && t.testsAutomated > 0) {
              return `${t.testsPassedFinal}/${t.testsAutomated} passed • auth.setup (.auth/admin.json) • Monocart`;
            }
            return 'Runs worker-safe auth.setup + ticket & affected regression specs';
          },
          subBoxes: (state, ev) => {
            const p9 = state.phaseEngine?.phase9;
            const exp = state.intelligence?.experience || {};
            const st = ev ? ev.status : 'waiting';
            return [
              {
                id: 'sub-auth-setup',
                title: 'Worker-Safe Auth (.auth/admin)',
                metric: p9?.authSetup?.exists ? `Immutable ✓` : 'Pending',
                status: p9?.authSetup?.exists ? 'passed' : st,
                tone: p9?.authSetup?.exists ? 'pass' : '',
                phases: ['p9']
              },
              {
                id: 'sub-experience-store',
                title: 'Experience Store & EWMA',
                metric: `${exp.wins || 0}W / ${exp.counterExamples || 0}CE • ${p9?.timings?.trackedSpecs || 0} timings`,
                status: st === 'waiting' ? 'ready' : st,
                phases: ['p8', 'p9']
              }
            ];
          }
        },
        {
          step: 'rca-heal',
          label: 'RCA, Triage, Governor & Diff Guard',
          agent: 'script-agent',
          phases: ['p8'],
          ragBadge: '🛡️ triage:analyze + check-diff',
          liveSummary: (state, ev) => {
            const gov = state.intelligence?.healGovernor || {};
            if (ev?.status === 'repaired') {
              return `Repaired (attempt #${ev.rcaAttempt || 1}) • Diff Guard passed • Budget ${gov.healsAttempted || 0}/${gov.policy?.maxHealsPerRun || 3}`;
            }
            if (ev?.status === 'skipped') {
              return `100% first-run pass (0 heals needed) • Governor armed`;
            }
            return ev?.message || `Governor max ${gov.policy?.maxHealsPerRun || 3} heals • Blocks assertion weakening`;
          },
          subBoxes: (state, ev) => {
            const gov = state.intelligence?.healGovernor || {};
            const st = ev ? ev.status : 'waiting';
            return [
              {
                id: 'sub-triage-classify',
                title: 'triage:analyze Classifier',
                metric: '4 categories',
                status: st === 'waiting' ? 'ready' : st,
                phases: ['p8']
              },
              {
                id: 'sub-heal-governor',
                title: 'Self-Heal Governor',
                metric: `${gov.healsAttempted || 0}/${gov.policy?.maxHealsPerRun || 3} • Q=${gov.quarantine?.count || 0}`,
                status: gov.canHealNow ? 'ready' : 'failed',
                tone: gov.canHealNow ? 'pass' : 'fail',
                phases: ['p8']
              },
              {
                id: 'sub-diff-guard',
                title: 'triage:check-diff Guard',
                metric: '0 downgrades',
                status: st === 'failed' ? 'failed' : 'passed',
                tone: st === 'failed' ? 'fail' : 'pass',
                phases: ['p8']
              }
            ];
          }
        },
        {
          step: 'corpus-sync',
          label: '3-Corpus, Vectors, Graph & Tags',
          agent: 'script-agent',
          phases: ['p5', 'p6', 'p9'],
          ragBadge: '🔄 index:sync + tags:sync',
          liveSummary: (state) => {
            const p5 = state.phaseEngine?.phase5;
            const p6 = state.phaseEngine?.phase6;
            return `${p5?.totalChunks || 0} chunks • ${p5?.totalVectors || 0} int8 vecs (${p5?.totalVectorDiskKb || 0} KB) • ${(p6?.structuralGraph?.totalNodes || 0) + (p6?.ticketsGraph?.totalNodes || 0)} graph nodes`;
          },
          subBoxes: (state, ev) => {
            const p5 = state.phaseEngine?.phase5;
            const p6 = state.phaseEngine?.phase6;
            const st = ev ? ev.status : 'waiting';
            return [
              {
                id: 'sub-sync-corpora',
                title: '3-Corpus + Secret Redact',
                metric: `${p5?.totalChunks || 0} ch • ${p5?.totalRedactions || 0} red`,
                status: st === 'waiting' ? 'ready' : st,
                phases: ['p5']
              },
              {
                id: 'sub-sync-vectors',
                title: 'BM25F + int8 Vectorize',
                metric: `${p5?.totalVectorDiskKb || 0} KB • 384d`,
                status: st === 'waiting' ? 'ready' : st,
                phases: ['p5']
              },
              {
                id: 'sub-sync-graphs',
                title: 'Partitioned Graph Build',
                metric: `${p6?.structuralGraph?.totalNodes || 0}n / ${p6?.ticketsGraph?.totalNodes || 0}n`,
                status: st === 'waiting' ? 'ready' : st,
                phases: ['p6']
              }
            ];
          }
        },
        {
          step: 'ctx-gate',
          label: 'Fail-Closed ctx:gate & RAG Eval',
          agent: 'script-agent',
          phases: ['p7'],
          ragBadge: '🚦 ctx:gate --with-eval',
          deriveStatus: (state, ev, stepMap) => {
            if (ev) return ev.status;
            const gate = state.phaseEngine?.phase7?.ctxGate;
            const syncEv = stepMap['corpus-sync'];
            if (syncEv && (syncEv.status === 'passed' || syncEv.status === 'repaired')) {
              return gate?.passed ? 'passed' : 'failed';
            }
            return 'waiting';
          },
          liveSummary: (state) => {
            const gate = state.phaseEngine?.phase7?.ctxGate;
            const m = state.intelligence?.ragEval?.metrics;
            if (gate) {
              return `${gate.passedCount}/${gate.totalCount} PASS • Recall ${pct(m?.recallAt8)} • nDCG ${pct(m?.ndcgAt8)} • Ground ${pct(m?.meanLexicalGrounding)}`;
            }
            return '5 fail-closed validators + 24-query RAG Golden Eval';
          },
          subBoxes: (state) => {
            const gate = state.phaseEngine?.phase7?.ctxGate;
            const validators = gate?.validators || [];
            if (validators.length === 0) {
              return [
                { id: 'sub-ctx-secrets', title: 'secret-scan (--strict)', metric: 'pending', status: 'waiting', phases: ['p7'] },
                { id: 'sub-ctx-anchors', title: 'verify-anchors', metric: 'pending', status: 'waiting', phases: ['p7'] },
                { id: 'sub-ctx-lint', title: 'lint-arch (Rule 0 + Tags)', metric: 'pending', status: 'waiting', phases: ['p7'] },
                { id: 'sub-ctx-health', title: 'context-health-check', metric: 'pending', status: 'waiting', phases: ['p7'] },
                { id: 'sub-rag-eval', title: 'rag-eval-guard (24q)', metric: 'pending', status: 'waiting', phases: ['p7'] }
              ];
            }
            const idMap = {
              'secret-scan': 'sub-ctx-secrets',
              'verify-anchors': 'sub-ctx-anchors',
              'lint-arch': 'sub-ctx-lint',
              'context-health-check': 'sub-ctx-health',
              'rag-eval-guard': 'sub-rag-eval'
            };
            const shortMetric = (v) => {
              if (v.id === 'rag-eval-guard') {
                const g = state.intelligence?.ragEval?.guard;
                return g ? `${g.passedCount}/${g.totalChecks} ${v.passed ? '✓' : '✗'}` : v.passed ? 'PASS' : 'FAIL';
              }
              return v.passed ? `PASS (${v.elapsedMs}ms)` : 'FAIL';
            };
            return validators.map((v) => ({
              id: idMap[v.id] || `sub-${v.id}`,
              title: v.id,
              metric: shortMetric(v),
              status: v.passed ? 'passed' : 'failed',
              tone: v.passed ? 'pass' : 'fail',
              phases: ['p7']
            }));
          }
        }
      ]
    },
    {
      stage: 'SHIP',
      title: '6. SHIP, CLOSE & CI/CD',
      steps: [
        {
          step: 'ci-select',
          label: 'LPT Shards & RAG PR Impact',
          agent: 'script-agent',
          phases: ['p9', 'p10'],
          deriveStatus: (state, ev, stepMap) => {
            if (ev) return ev.status;
            if (stepMap['raise-pr']?.status === 'passed' || stepMap['corpus-sync']?.status === 'passed') {
              return 'passed';
            }
            return 'waiting';
          },
          liveSummary: (state) => {
            const sh = state.phaseEngine?.phase9?.sharding;
            const imp = state.phaseEngine?.phase10?.prImpact;
            return `4 LPT shards (${sh?.balanceRatio || '1.00'}x ratio, ${sh?.totalSpecs || 0} specs) • ${imp?.totalAffected || 0} PR-impacted`;
          }
        },
        {
          step: 'raise-pr',
          label: 'Commit, Push & Raise PR',
          agent: 'git-agent',
          phases: ['p0-4'],
          liveSummary: (state, ev) => {
            const pr = state.selectedTicket?.prNumber;
            return ev ? `PR ${pr || 'Created'} • Conventional Commit + Jira comment` : 'Stages verified files, commits, pushes & raises PR';
          }
        },
        {
          step: 'jira-close',
          label: 'Sub-task Audit & Close (CL)',
          agent: 'jira-agent',
          phases: ['p0-4'],
          liveSummary: (state, ev) => {
            const sub = state.phaseEngine?.phase6?.ticketGraphSlice?.subtasks?.[0];
            return ev ? `Closed ${sub || 'Sub-task'} & ${state.selectedTicket.ticket} (siblings audited)` : 'Self-assigns, closes QA sub-task, audits siblings & closes parent';
          }
        },
        {
          step: 'jenkins-ci',
          label: 'Jenkins 6-Stage Docker CI/CD',
          agent: 'jenkins-ci',
          phases: ['p9', 'p10'],
          ragBadge: '🐳 Docker + 6-Stage Jenkinsfile',
          deriveStatus: (state, ev, stepMap) => {
            if (ev) return ev.status;
            if (stepMap['raise-pr']?.status === 'passed') return 'passed';
            return 'waiting';
          },
          liveSummary: (state) => {
            const p10 = state.phaseEngine?.phase10;
            const sum = p10?.latestTestSummary;
            return sum && sum.total > 0
              ? `6 Stages Ready • Latest summary: ${sum.passed}/${sum.total} pass • Docker + Notify`
              : 'Docker → ctx:gate → ci:select → Parallel Shards → Merge → Notify';
          },
          subBoxes: (state) => {
            const stages = state.phaseEngine?.phase10?.stages || [];
            const prDone = (state.events || []).some((e) => e.step === 'raise-pr' && e.status === 'passed');
            return stages.map((st) => ({
              id: `sub-jenkins-${st.id.toLowerCase()}`,
              title: `${st.id}: ${st.name}`,
              metric: prDone ? 'Wired ✓' : 'Pipeline',
              status: prDone ? 'passed' : 'ready',
              tone: prDone ? 'pass' : '',
              phases: st.id === 'S1' || st.id === 'S4' ? ['p9', 'p10'] : ['p10']
            }));
          }
        }
      ]
    }
  ];

  /**
   * 8 Shared Layer-3 Engine Architecture Boxes rendered directly beneath the swimlanes
   * in the same Delivery Flow diagram — giving instant visual + click access to every
   * Phase 5–10 technical subsystem and its live outputs.
   */
  function buildEngineArchitectureBoxes(state) {
    const p5 = state.phaseEngine?.phase5 || {};
    const p6 = state.phaseEngine?.phase6 || {};
    const p7 = state.phaseEngine?.phase7 || {};
    const p8 = state.phaseEngine?.phase8 || {};
    const p9 = state.phaseEngine?.phase9 || {};
    const p10 = state.phaseEngine?.phase10 || {};
    const intel = state.intelligence || {};
    const evalM = intel.ragEval?.metrics || {};
    const exp = intel.experience || {};
    const bandit = intel.selectorBandit || {};
    const gov = intel.healGovernor || {};

    return [
      {
        id: 'engine-corpus-jira',
        icon: '🎫',
        title: 'Corpus 1: Jira & Plans',
        phases: ['p5'],
        desc: 'Jira issues, test-plans/ TC rows & manual reports chunked with SHA-256 + secret redaction.',
        stats: [
          { text: `${p5.corpora?.jira?.chunks || 0} chunks`, cls: 'accent' },
          { text: `${(p5.corpora?.jira?.bm25Vocab || 0).toLocaleString()} BM25 terms`, cls: '' },
          { text: `jira.i8 (${p5.corpora?.jira?.diskKb || 0} KB)`, cls: 'good' }
        ]
      },
      {
        id: 'engine-corpus-docs',
        icon: '📚',
        title: 'Corpus 2: Docs & Gotchas',
        phases: ['p5', 'p7'],
        desc: 'application_knowledge.md, app_gotchas.md & explorer-agent reports with Evidence Tiers.',
        stats: [
          { text: `${p5.corpora?.docs?.chunks || 0} chunks`, cls: 'accent' },
          { text: `${p5.corpora?.docs?.gotchasCount || 0} gotchas`, cls: '' },
          { text: `${p7.explorations?.count || 0} explorations`, cls: 'good' }
        ]
      },
      {
        id: 'engine-corpus-code',
        icon: '🧩',
        title: 'Corpus 3: TS AST Code',
        phases: ['p0-4', 'p5'],
        desc: 'TypeScript AST symbols across pages/, tests/, fixtures/, test-data/, utils/ & api/ with [L-L].',
        stats: [
          { text: `${p5.corpora?.code?.chunks || 0} chunks`, cls: 'accent' },
          { text: `${p5.corpora?.code?.pageObjects || 0} POs / ${p5.corpora?.code?.methods || 0} methods`, cls: '' },
          { text: `code.i8 (${p5.corpora?.code?.diskKb || 0} KB)`, cls: 'good' }
        ]
      },
      {
        id: 'engine-vectors-rerank',
        icon: '🧬',
        title: 'BM25F, int8 Vectors & CE',
        phases: ['p5', 'p6'],
        desc: 'Local ONNX bge-small-en-v1.5 (384d int8) + 4-Tier RRF (k=60) + ms-marco Cross-Encoder + ABSTAIN.',
        stats: [
          { text: `${p5.totalVectors || 0} vecs (${p5.totalVectorDiskKb || 0} KB)`, cls: 'accent' },
          { text: `384d int8`, cls: '' },
          { text: `Offline (0 net)`, cls: 'good' }
        ]
      },
      {
        id: 'engine-knowledge-graph',
        icon: '🕸️',
        title: 'Partitioned Knowledge Graph',
        phases: ['p6'],
        desc: 'Structural code graph (POM/Fixture/Spec) + Tickets graph (Story/Plan/Spec) powering graph:affected.',
        stats: [
          { text: `Struct ${p6.structuralGraph?.totalNodes || 0}n/${p6.structuralGraph?.totalEdges || 0}e`, cls: 'accent' },
          { text: `Tickets ${p6.ticketsGraph?.totalNodes || 0}n/${p6.ticketsGraph?.totalEdges || 0}e`, cls: '' },
          { text: `${p10.prImpact?.totalAffected || 0} ticket-impacted`, cls: 'good' }
        ]
      },
      {
        id: 'engine-eval-gate',
        icon: '🚦',
        title: 'RAG Eval & Fail-Closed Gate',
        phases: ['p7'],
        desc: '24-query Golden Benchmark + Lexical Grounding Guard + 5/5 mechanical fail-closed ctx:gate.',
        stats: [
          { text: `ctx:gate ${p7.ctxGate?.passedCount || 0}/${p7.ctxGate?.totalCount || 5}`, cls: p7.ctxGate?.passed ? 'good' : '' },
          { text: `nDCG ${pct(evalM.ndcgAt8)}`, cls: 'accent' },
          { text: `ABSTAIN F1 ${pct(evalM.abstentionF1)}`, cls: 'good' }
        ]
      },
      {
        id: 'engine-learning-loop',
        icon: '🛡️',
        title: 'Governor, Bandit & API Seed',
        phases: ['p8'],
        desc: 'Self-Heal Governor (max 3), Diff Guard, Experience Store wins/counter-examples, Bandit & apiSeeder.',
        stats: [
          { text: `${exp.wins || 0}W / ${exp.counterExamples || 0}CE`, cls: 'accent' },
          { text: `Bandit ${bandit.uniqueSelectors || 0} (${bandit.overallReliabilityPct ?? 100}%)`, cls: 'good' },
          { text: `Gov ${gov.healsAttempted || 0}/${gov.policy?.maxHealsPerRun || 3}`, cls: '' }
        ]
      },
      {
        id: 'engine-ci-sharding',
        icon: '🐳',
        title: 'LPT Shards, Docker & Jenkins',
        phases: ['p9', 'p10'],
        desc: 'Worker-safe .auth/admin.json, EWMA LPT 4-shard planner, Blob merge, Tag Matrix & 6-stage Jenkinsfile.',
        stats: [
          { text: `LPT ${p9.sharding?.balanceRatio || '1.00'}x (4 shards)`, cls: 'good' },
          { text: `Tags ${p9.tagMatrix?.moduleTaggedSpecs || 0}/${p9.tagMatrix?.totalSpecs || 0}`, cls: 'accent' },
          { text: `6 CI Stages + Docker`, cls: '' }
        ]
      }
    ];
  }

  /**
   * Comprehensive Live Technical Inspector Factory.
   * Clicking ANY swimlane step box, ANY inline sub-box, or ANY Layer 3 Engine box
   * resolves to a deeply structured, live-data-populated technical explanation.
   */
  function getNodeTechnicalDetails(nodeId, state, stepEvent) {
    const t = state.selectedTicket || {};
    const events = state.events || [];
    const p5 = state.phaseEngine?.phase5 || {};
    const p6 = state.phaseEngine?.phase6 || {};
    const p7 = state.phaseEngine?.phase7 || {};
    const p8 = state.phaseEngine?.phase8 || {};
    const p9 = state.phaseEngine?.phase9 || {};
    const p10 = state.phaseEngine?.phase10 || {};
    const ta = state.phaseEngine?.ticketArtifacts || {};
    const intel = state.intelligence || {};
    const arch = state.architecture || {};
    const evalM = intel.ragEval?.metrics || {};
    const evalG = intel.ragEval?.guard || {};
    const exp = intel.experience || {};
    const gov = intel.healGovernor || {};
    const bandit = intel.selectorBandit || {};
    const slice = p6.ticketGraphSlice || {};

    const planRagEv = findLatestRagEvent(events, 'planning');
    const autoRagEv = findLatestRagEvent(events, 'automation');

    const map = {
      // ==================== STAGE 1: BRANCH ====================
      'branch-create': () => ({
        title: 'Safe Branch Creation (CB) — git-agent',
        phases: ['p0-4'],
        agent: 'git-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Verifies the active Git branch, blocks direct work on main/master, fetches & pulls latest origin/main, and checks out a dedicated ticket branch (e.g., CTMQ-107-QA-Testing).',
        whyWeBuiltIt:
          'Guarantees branch isolation and zero accidental commits to main/master across autonomous multi-agent runs (GEMINI.md Rule 4).',
        liveSummary:
          stepEvent?.message || `Active branch: ${t.branch || state.gitInfo?.branch || 'pending'}`,
        liveMetrics: [
          { label: 'Active Branch', value: stepEvent?.branch || t.branch || state.gitInfo?.branch || 'N/A' },
          { label: 'Protected Branch Guard', value: (stepEvent?.branch || t.branch) !== 'main' ? 'SAFE (≠ main)' : 'BLOCKED', sub: 'main / master protected' },
          { label: 'Duration', value: stepEvent?.durationSec ? `${stepEvent.durationSec}s` : 'N/A' },
          { label: 'Latest Commit', value: (state.gitInfo?.lastCommit || 'N/A').slice(0, 38) }
        ],
        technicalParams: [
          { name: 'Branch Naming Pattern', value: '{TicketNumber}-QA-Testing or feat/<slug>' },
          { name: 'Safety Rule', value: 'Blocks git commit / merge directly on main or master' },
          { name: 'Dirty Tree Handling', value: 'Auto-stashes WIP before pulling origin/main, then pops' }
        ],
        inputs: ['Jira Ticket Key', 'Current Git HEAD & origin/main'],
        outputs: ['Isolated Ticket Branch ready for planning & automation'],
        cliCommand: `git checkout main && git pull origin main && git checkout -b ${t.ticket || 'CTMQ-XX'}-QA-Testing`
      }),

      'sub-branch-guard': () => map['branch-create'](),

      // ==================== STAGE 2: DEFINE ====================
      'jira-fetch': () => ({
        title: 'Jira Fetch & Story Analysis — plan-agent',
        phases: ['p0-4'],
        agent: 'plan-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Connects via Atlassian MCP (getJiraIssue) to ingest the parent story summary, acceptance criteria, description, linked issues, comments, and existing sub-tasks.',
        whyWeBuiltIt:
          'Grounds every test case directly in real Jira acceptance criteria instead of manual copy-paste, and detects whether a "QA Testing Antigravity" sub-task already exists.',
        liveSummary: stepEvent?.message || `Ingesting ${t.ticket} story requirements via Atlassian MCP`,
        liveMetrics: [
          { label: 'Ticket', value: t.ticket || 'N/A' },
          { label: 'QA Sub-task', value: slice.subtasks?.[0] || 'Pending / Auto-create' },
          { label: 'Module Detected', value: slice.modules?.[0] || 'Inferred from story' },
          { label: 'Duration', value: stepEvent?.durationSec ? `${stepEvent.durationSec}s` : 'N/A' }
        ],
        technicalParams: [
          { name: 'MCP Tool', value: 'atlassian:getJiraIssue / searchJiraIssuesUsingJql' },
          { name: 'Role Boundary', value: 'plan-agent NEVER reads raw Playwright code during planning' },
          { name: 'Requirement Stamp', value: 'Jira text treated as REQUIREMENT INPUT, not proven runtime UI' }
        ],
        inputs: [`Jira Issue Key (${t.ticket || 'CTMQ-XX'})`, 'Atlassian Cloud MCP Session'],
        outputs: ['Parsed Acceptance Criteria', 'Sub-task Audit', 'Keywords for Plan-Scoped Hybrid RAG'],
        cliCommand: `Add Testcase ${t.ticket || 'CTMQ-XX'} (Atlassian MCP getJiraIssue)`
      }),

      'rag-plan-query': () => {
        const ev = planRagEv || stepEvent;
        const meta = ev?.meta || {};
        return {
          title: 'Plan-Scoped Hybrid RAG (--scope planning)',
          phases: ['p5', 'p6'],
          agent: 'plan-agent',
          status: ev?.status || 'waiting',
          whatItDoes:
            'Executes a 4-tier hybrid retrieval across Corpus 1 (Jira Tickets, Test Plans, Manual Reports) + Corpus 2 (Domain Blueprint & Explorations) + Tickets Knowledge Graph, fusing Anchor (1.5) + BM25F (1.0) + Local ONNX 384d int8 Vectors (1.0) + Graph Expansion (0.7) via RRF (k=60), then reranks with local ms-marco-MiniLM-L-6-v2 Cross-Encoder and enforces the calibrated ABSTAIN gate.',
          whyWeBuiltIt:
            'Prevents plan-agent from hallucinating business rules or duplicating scenarios from related prior tickets while mechanically blocking all raw Playwright code (0 code/gotcha leaks) to preserve strict Separation of Concerns.',
          liveSummary:
            ev?.message ||
            `Queries ${p5.corpora?.jira?.chunks || 0} Jira/Plan chunks + ${p5.corpora?.docs?.chunks || 0} Domain Doc chunks offline.`,
          liveMetrics: [
            { label: 'Grounded Hits', value: ev?.ragHits !== undefined ? `${ev.ragHits} hits` : 'Pending', sub: `Scope: planning` },
            { label: 'ABSTAIN Gate', value: ev?.ragAbstain ? 'ABSTAINED' : 'GROUNDED (false)', sub: 'OOD safety brake' },
            { label: 'Code Leaks', value: '0 leaks', sub: 'Corpus 3 mechanically blocked' },
            { label: 'Eval Planning nDCG@8', value: pct(intel.ragEval?.byScope?.planning?.ndcgAt8), sub: `Lex Ground ${pct(intel.ragEval?.byScope?.planning?.meanLexicalGrounding)}` }
          ],
          liveTable: meta.topHits?.length
            ? {
                title: 'Live Top Reranked Hits (This Run)',
                headers: ['Chunk / Title', 'Corpus', 'Kind', 'BM25', 'Vector', 'CE Prob'],
                rows: meta.topHits.map((h) => [h.name, h.corpus, h.kind, h.bm25Score, h.vectorScore, h.rerankProb ?? '-'])
              }
            : {
                title: `Ticket Knowledge Graph Context (${t.ticket || 'Selected Ticket'})`,
                headers: ['Graph Relation', 'Linked Artifacts / Nodes'],
                rows: [
                  ['belongs_to_module', (slice.modules || []).join(', ') || 'None indexed yet'],
                  ['has_subtask', (slice.subtasks || []).join(', ') || 'None indexed yet'],
                  ['has_test_plan', (slice.testPlans || []).join(', ') || 'None indexed yet'],
                  ['has_manual_report', (slice.manualReports || []).join(', ') || 'None indexed yet'],
                  ['references_ticket (Docs)', (slice.domainDocs || []).slice(0, 3).join(', ') || 'None']
                ]
              },
          technicalParams: [
            { name: 'Allowed Corpora', value: 'Corpus 1 (jira) + Corpus 2 (domain_doc, exploration) ONLY' },
            { name: 'Blocked Corpora', value: 'Corpus 3 (code AST) + gotcha implementation traps' },
            { name: 'Fusion Formula', value: 'RRF (k = 60): Anchor 1.5 + BM25F 1.0 + int8 Vector 1.0 + Graph 0.7' },
            { name: 'Embedding & Reranker', value: `${p5.embeddingModel || 'Xenova/bge-small-en-v1.5'} (384d int8) + ${p6.rerankerModel || 'Xenova/ms-marco-MiniLM-L-6-v2'}` },
            { name: 'Network Calls at Query Time', value: '0 (100% local offline ONNX inference)' }
          ],
          inputs: ['Ticket Summary & Domain Keywords', '.context/bm25-jira.json & bm25-docs.json', '.context/jira.i8 & docs.i8', '.context/graph-tickets.json'],
          outputs: ['Token-budgeted Grounded Requirement Packet', 'Related Prior Tickets & Deduplication Context', 'ABSTAIN decision'],
          cliCommand: `npm run rag:query -- --scope planning --ticket ${t.ticket || 'CTMQ-XX'} "<summary & domain keywords>"`
        };
      },

      'sub-plan-bm25': () => ({
        title: 'Shared-Tokenizer Okapi BM25F Lexical Search (Planning)',
        phases: ['p5'],
        agent: 'context-engine',
        status: planRagEv?.status || 'ready',
        whatItDoes:
          'Tokenizes queries and documents using a single shared tokenizer (camelCase/snake_case splitting, route path parsing, ticket key preservation like CTMQ-107, stopword removal) and ranks Corpus 1 + Corpus 2 via Okapi BM25F with Evidence Tier weighting.',
        whyWeBuiltIt:
          'Exact domain terms (API routes like /api/orders/{id}/void, status names like Voided, ticket keys like CTMQ-106) are matched with razor precision where pure dense vectors alone can blur exact identifiers.',
        liveSummary: `Indexed ${(p5.corpora?.jira?.bm25Vocab || 0).toLocaleString()} Jira terms + ${(p5.corpora?.docs?.bm25Vocab || 0).toLocaleString()} Docs terms across ${(p5.corpora?.jira?.chunks || 0) + (p5.corpora?.docs?.chunks || 0)} chunks.`,
        liveMetrics: [
          { label: 'Jira BM25F Vocab', value: (p5.corpora?.jira?.bm25Vocab || 0).toLocaleString(), sub: `${p5.corpora?.jira?.chunks || 0} chunks` },
          { label: 'Docs BM25F Vocab', value: (p5.corpora?.docs?.bm25Vocab || 0).toLocaleString(), sub: `${p5.corpora?.docs?.chunks || 0} chunks` },
          { label: 'RRF Tier Weight', value: '1.0 (BM25F) + 1.5 (Anchor)', sub: 'k = 60' },
          { label: 'Evidence Tiering', value: '1.0 → 0.05', sub: 'Verified vs Refuted' }
        ],
        technicalParams: [
          { name: 'Tokenizer', value: 'scripts/context-engine/tokenizer.js (shared index & query)' },
          { name: 'Scorer', value: 'Okapi BM25F (field-boosted title/name/ticketKey/body)' },
          { name: 'Index Files', value: '.context/bm25-jira.json, .context/bm25-docs.json' }
        ],
        inputs: ['Query tokens', '.context/bm25-jira.json', '.context/bm25-docs.json'],
        outputs: ['Top-K BM25F ranked candidate chunks with lexical scores'],
        cliCommand: `npm run corpus:query -- --corpus jira --explain "<keywords>"`
      }),

      'sub-plan-vectors': () => map['engine-vectors-rerank'](),
      'sub-plan-graph': () => map['engine-knowledge-graph'](),

      'sub-plan-rerank': () => {
        const ev = planRagEv || stepEvent;
        return {
          title: '4-Tier RRF Fusion (k=60), Cross-Encoder Rerank & Calibrated ABSTAIN Gate',
          phases: ['p6', 'p7'],
          agent: 'context-engine',
          status: ev?.status || 'ready',
          whatItDoes:
            'Fuses ranked lists from Anchor Exact (1.5), BM25F (1.0), ONNX int8 Vector Cosine (1.0), and Knowledge Graph Expansion (0.7) via Reciprocal Rank Fusion (1 / (60 + rank)), diversifies Pass-1 candidates (max 2/file), rescores them jointly with local ONNX ms-marco-MiniLM-L-6-v2 Cross-Encoder, and evaluates the Calibrated ABSTAIN Gate.',
          whyWeBuiltIt:
            'Bi-encoder vectors and BM25 score query and document independently; the Cross-Encoder reads query+passage together for high precision (nDCG@8 = ' +
            pct(evalM.ndcgAt8) +
            '), while the ABSTAIN gate halts hallucination on out-of-domain queries (ABSTAIN F1 = ' +
            pct(evalM.abstentionF1) +
            ').',
          liveSummary: ev?.message || `ABSTAIN Gate: 0 false abstains, 0 OOD leaks across 24 golden queries.`,
          liveMetrics: [
            { label: 'Cross-Encoder Model', value: 'ms-marco-MiniLM-L-6-v2', sub: 'Local quantized ONNX' },
            { label: 'Global nDCG@8', value: pct(evalM.ndcgAt8), sub: `Floor >= 65%` },
            { label: 'ABSTAIN Gate F1', value: pct(evalM.abstentionF1), sub: `0 false abstains • 0 OOD leaks` },
            { label: 'Lexical Grounding', value: pct(evalM.meanLexicalGrounding), sub: `Anti-hallucination guard` }
          ],
          technicalParams: [
            { name: 'RRF Formula', value: 'score = Σ weight_tier / (60 + rank_tier)' },
            { name: 'Pass-1 Diversity Cap', value: 'Max 2 chunks/file in Pass 1; Max 3/file in Anchor tier' },
            { name: 'ABSTAIN Triggers (Neural)', value: 'zeroLex & CE<0.25 & Vec<0.72 | lowLex<0.35 & CE<0.02 | Vec<0.54 & CE<0.05' },
            { name: 'ABSTAIN Action', value: 'Emits "## ABSTAIN - THIS PACKET IS NOT GROUNDED" → routes to explorer-agent' }
          ],
          inputs: ['4-Tier Pass-1 Candidates', 'Local ONNX ms-marco-MiniLM-L-6-v2'],
          outputs: ['Reranked Top-K Grounded Context Packet (or ABSTAIN signal)'],
          cliCommand: `npm run rag:verify && npm run rag:sweep:abstain`
        };
      },

      'explorer-check': () => ({
        title: 'Read-Only Live Explorer Fallback (explorer-agent)',
        phases: ['p7'],
        agent: 'explorer-agent',
        status: stepEvent?.status || (planRagEv && !planRagEv.ragAbstain ? 'skipped' : 'waiting'),
        whatItDoes:
          'When Hybrid RAG hits ABSTAIN or DOM/API behavior is ambiguous, explorer-agent inspects Render staging in strictly read-only mode (zero UI/API/DB mutation), tags every finding with an Evidence Tier, saves a report to context_docs/explorations/, and re-indexes Corpus 2.',
        whyWeBuiltIt:
          'Eliminates guessing when new UI features are not yet in the corpus, turning live verified observations into durable, ranked RAG knowledge for all future runs.',
        liveSummary:
          planRagEv && !planRagEv.ragAbstain
            ? `Standby: Hybrid RAG was grounded (ABSTAIN=false) for ${t.ticket}. ${p7.explorations?.count || 0} saved exploration report(s) active in Corpus 2.`
            : stepEvent?.message || 'Ready to probe Render staging read-only whenever RAG abstains.',
        liveMetrics: [
          { label: 'Trigger Condition', value: planRagEv?.ragAbstain ? 'TRIGGERED (ABSTAIN)' : 'STANDBY (Grounded)' },
          { label: 'Indexed Explorations', value: String(p7.explorations?.count || 0), sub: 'context_docs/explorations/' },
          { label: 'Write Policy', value: 'STRICTLY READ-ONLY', sub: '0 UI/API/DB mutations' },
          { label: 'Evidence Tiers', value: '4 Tiers (1.0 → 0.05)', sub: 'Modulates BM25 & RAG rank' }
        ],
        liveTable: {
          title: 'Evidence Tier Ranking Weights (Corpus 2)',
          headers: ['Tier Label', 'RAG Multiplier', 'Meaning'],
          rows: (p7.explorations?.evidenceTiers || []).map((et) => [et.label, `${et.weight}x`, et.meaning])
        },
        technicalParams: [
          { name: 'Skill Path', value: '.agents/skills/explorer-agent/SKILL.md' },
          { name: 'Auto-Indexed Folder', value: 'context_docs/explorations/*.md (kind: exploration)' },
          { name: 'Visible in Scopes', value: 'Both --scope planning and --scope automation' }
        ],
        inputs: ['RAG ABSTAIN signal or "Explore {route/topic}" prompt', 'Render Staging (read-only)'],
        outputs: ['Evidence-tiered Markdown report in context_docs/explorations/', 'Refreshed Corpus 2 index'],
        cliCommand: `Explore /orders modal aria roles (followed by npm run index:sync)`
      }),

      'testcase-design': () => ({
        title: 'Blueprint Grounding & QA Test Case Design (EP/BVA)',
        phases: ['p0-4'],
        agent: 'plan-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Cross-references Jira ACs with context_docs/application_knowledge.md and Plan-Scoped RAG hits, then designs Positive, Negative, Edge, and API/DB scenarios using Equivalence Partitioning (EP), Boundary Value Analysis (BVA), State Transition, and Decision Table methods.',
        whyWeBuiltIt:
          'Produces thorough, non-overlapping QA coverage rooted in cross-feature domain constraints (e.g., Active-only dropdown filters, read-only Voided lockouts, Rule 0 DB checks).',
        liveSummary:
          ta.testPlan && ta.testPlan.scenarioCount > 0
            ? `Designed ${ta.testPlan.scenarioCount} structured test scenarios in ${ta.testPlan.file}.`
            : stepEvent?.message || 'Designing structured QA scenarios...',
        liveMetrics: [
          { label: 'Scenarios Designed', value: ta.testPlan ? `${ta.testPlan.scenarioCount} TCs` : 'Pending' },
          { label: 'Blueprint Modules', value: `${arch.blueprintModules || 0} modules`, sub: 'application_knowledge.md' },
          { label: 'Duration', value: stepEvent?.durationSec ? `${stepEvent.durationSec}s` : 'N/A' },
          { label: 'Techniques', value: 'EP / BVA / State / DT' }
        ],
        liveTable: ta.testPlan?.scenarios?.length
          ? {
              title: `Scenarios in ${ta.testPlan.file}`,
              headers: ['Scenario Summary'],
              rows: ta.testPlan.scenarios.map((s) => [s])
            }
          : null,
        technicalParams: [
          { name: 'Domain Blueprint', value: 'context_docs/application_knowledge.md' },
          { name: 'Output Artifact', value: `test-plans/${t.ticket || 'CTMQ-XX'}.md` }
        ],
        inputs: ['Jira ACs', 'Plan-Scoped Hybrid RAG Packet', 'application_knowledge.md'],
        outputs: ['Consolidated Test Plan Markdown table (TC-01..TC-N)'],
        cliCommand: `Add Testcase ${t.ticket || 'CTMQ-XX'}`
      }),

      'subtask-sync': () => ({
        title: 'Jira Sub-task Sync & Corpus 1+2 Refresh',
        phases: ['p0-4', 'p5'],
        agent: 'plan-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Creates or updates the "QA Testing Antigravity" Jira sub-task description via Atlassian MCP, writes test-plans/{Ticket}.md, updates application_knowledge.md, upserts the ticket into .context/jira-raw-cache.json, and runs npm run index:sync.',
        whyWeBuiltIt:
          'Keeps Jira, local markdown test plans, and the 3-Corpus RAG engine synchronized immediately so future tickets can retrieve this ticket’s rules and scenarios.',
        liveSummary: stepEvent?.message || `Syncs Jira sub-task, test-plans/${t.ticket}.md & Corpus 1+2.`,
        liveMetrics: [
          { label: 'QA Sub-task', value: slice.subtasks?.[0] || 'QA Testing Antigravity' },
          { label: 'Local Test Plan', value: ta.testPlan?.file || `test-plans/${t.ticket}.md` },
          { label: 'Cached Jira Issues', value: String(p5.corpora?.jira?.cachedIssues || 0) },
          { label: 'Corpus 1 Chunks', value: String(p5.corpora?.jira?.chunks || 0) }
        ],
        technicalParams: [
          { name: 'Jira MCP Actions', value: 'createJiraIssue / editJiraIssue' },
          { name: 'Index Sync', value: 'npm run index:sync (~0.8s incremental SHA-256 reuse)' }
        ],
        inputs: ['Designed Test Plan', 'New Domain Rules'],
        outputs: ['Updated Jira Sub-task', `test-plans/${t.ticket || 'CTMQ-XX'}.md`, 'Synced Corpus 1 + 2'],
        cliCommand: `npm run index:sync`
      }),

      // ==================== STAGE 3: MANUAL QA ====================
      'staging-check': () => ({
        title: 'Render Staging Wake-Up & Rule 0 Strictly Read-Only DB Guard',
        phases: ['p0-4', 'p8'],
        agent: 'manual-qa-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Pings the Render staging app (waking free-tier cold starts or triggering RENDER_DEPLOY_HOOK_URL if needed) and verifies Neon PostgreSQL connectivity strictly through the dual-layer read-only guard in utils/dbClient.ts.',
        whyWeBuiltIt:
          'Prevents false test failures from Render cold starts and enforces permanent Rule 0: zero SQL INSERT/UPDATE/DELETE/DDL ever hits Neon PostgreSQL directly.',
        liveSummary: stepEvent?.message || `Target: ${state.ctmqAppUrl || 'Render Staging'} • Neon DB Read-Only Guard active.`,
        liveMetrics: [
          { label: 'Staging Target', value: (state.ctmqAppUrl || 'Render').replace(/^https?:\/\//, '') },
          { label: 'Rule 0 DB Policy', value: 'READ-ONLY (SELECT)', sub: 'Immutable guardrail' },
          { label: 'Guard Layers', value: '2 Layers', sub: 'SQL blocklist + PG READ ONLY tx' },
          { label: 'Duration', value: stepEvent?.durationSec ? `${stepEvent.durationSec}s` : 'N/A' }
        ],
        technicalParams: [
          { name: 'Wake-up Script', value: 'scripts/staging-wakeup.js (npm run staging:check)' },
          { name: 'DB Guard File', value: p8.rule0DbGuard?.file || 'utils/dbClient.ts' },
          { name: 'Enforcement', value: (p8.rule0DbGuard?.layers || []).join(' + ') }
        ],
        inputs: ['.env BASE_URL & DATABASE_URL'],
        outputs: ['Verified online Render staging instance + read-only Neon DB session'],
        cliCommand: `npm run staging:check`
      }),

      'manual-exec': () => ({
        title: 'Live Human-Like Manual QA Verification (Visible Chrome)',
        phases: ['p0-4'],
        agent: 'manual-qa-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Invoked automatically before Playwright authoring: launches visible Google Chrome against Render staging, executes every scenario from the test plan (including visual/UX checks), cleans up ManualQA_* test records via UI/API only, and halts immediately if a real application bug is found.',
        whyWeBuiltIt:
          'Catches real application bugs BEFORE wasting time writing Playwright code, and captures exact live DOM roles, labels, API status codes, and edge behaviors so first-run Playwright accuracy stays high.',
        liveSummary:
          ta.manualReport
            ? `Overall Verdict: ${ta.manualReport.verdict} (${ta.manualReport.passedRatio || 'all scenarios'}) on Render staging.`
            : stepEvent?.message || 'Verifies all Jira TCs live in visible Google Chrome on staging.',
        liveMetrics: [
          { label: 'Verdict', value: ta.manualReport?.verdict || (stepEvent?.status === 'passed' ? 'PASS' : 'Pending') },
          { label: 'Scenarios Verified', value: ta.manualReport?.passedRatio || 'See report' },
          { label: 'Browser Mode', value: 'Visible Chrome', sub: 'channel: chrome, headless: false' },
          { label: 'Duration', value: stepEvent?.durationSec ? `${stepEvent.durationSec}s` : 'N/A' }
        ],
        technicalParams: [
          { name: 'Fail-Fast Gate', value: 'Halts orchestrator immediately on BUG_FOUND or BLOCKED' },
          { name: 'Data Cleanup Policy', value: 'UI or official REST DELETE API only (never DB SQL)' }
        ],
        inputs: [`test-plans/${t.ticket || 'CTMQ-XX'}.md`, 'Live Render Staging'],
        outputs: ['Verified app behavior (0 bugs) + Exact DOM/API observations'],
        cliCommand: `Manual Test ${t.ticket || 'CTMQ-XX'}`
      }),

      'findings-sync': () => ({
        title: 'Save Live Ground-Truth Report for script-agent',
        phases: ['p0-4', 'p5'],
        agent: 'manual-qa-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Persists verified selectors, ARIA roles, modal transitions, API endpoints/payloads, and cleanup findings to test-plans/{Ticket}-manual-report.md (also indexed into Corpus 1).',
        whyWeBuiltIt:
          'Gives script-agent verified ground truth instead of guesswork, dramatically reducing RCA retries and eliminating brittle locators.',
        liveSummary: ta.manualReport ? `Saved ${ta.manualReport.file} (${ta.manualReport.verdict}).` : stepEvent?.message || 'Saves ground-truth report.',
        liveMetrics: [
          { label: 'Report Artifact', value: ta.manualReport?.file || `test-plans/${t.ticket}-manual-report.md` },
          { label: 'Verdict', value: ta.manualReport?.verdict || 'Pending' },
          { label: 'RAG Indexing', value: 'Corpus 1 (manual_report)', sub: 'Queryable in future runs' }
        ],
        technicalParams: [
          { name: 'Reuse Behavior', value: 'script-agent skips re-running Chrome if PASS report already exists' }
        ],
        inputs: ['Live Chrome DOM & Network observations'],
        outputs: [`test-plans/${t.ticket || 'CTMQ-XX'}-manual-report.md`],
        cliCommand: `test-plans/${t.ticket || 'CTMQ-XX'}-manual-report.md`
      }),

      // ==================== STAGE 4: BUILD ====================
      'corpus-query': () => {
        const ev = autoRagEv || stepEvent;
        const meta = ev?.meta || {};
        return {
          title: 'Script-Scoped Hybrid RAG (--scope automation)',
          phases: ['p5', 'p6'],
          agent: 'script-agent',
          status: ev?.status || 'waiting',
          whatItDoes:
            'Queries Corpus 3 (TypeScript Code AST: Page Objects, methods, locators, fixtures, test-data, api/, specs) + Corpus 2 (App Gotchas & Explorations) + Structural Knowledge Graph using 4-tier RRF (k=60) + Cross-Encoder Rerank, emits surgical [Lstart-end] line ranges (zero full-file reads), flags semantic duplicates (cosine >= 0.85), and computes graph-linked affected regression specs.',
          whyWeBuiltIt:
            'Enforces maximum DRY reuse (avoiding duplicate Page Objects, locators, or redundant specs), cuts prompt token bloat by >75% via surgical line slices, and identifies impacted regression specs before writing a line of code.',
          liveSummary:
            ev?.message ||
            `Reused ${t.reusedMethods || 0} methods (${t.dryReusePct || 0}% DRY) across ${p5.corpora?.code?.chunks || 0} AST chunks.`,
          liveMetrics: [
            { label: 'Grounded Hits', value: ev?.ragHits !== undefined ? `${ev.ragHits} hits` : 'Pending', sub: 'Scope: automation' },
            { label: 'DRY Method Reuse', value: `${t.reusedMethods || 0} methods`, sub: `${t.dryReusePct || 0}% DRY reuse rate` },
            { label: 'Semantic Duplicates', value: `${ev?.ragDuplicates ?? 0} alerts`, sub: 'Cosine >= 0.85 guard' },
            { label: 'Eval Auto nDCG@8', value: pct(intel.ragEval?.byScope?.automation?.ndcgAt8), sub: `Lex Ground ${pct(intel.ragEval?.byScope?.automation?.meanLexicalGrounding)}` }
          ],
          liveTable: meta.topHits?.length
            ? {
                title: 'Live Top Code/Gotcha Hits (This Run)',
                headers: ['Symbol / Chunk', 'Kind', 'File & Lines', 'BM25', 'Vector', 'CE Prob'],
                rows: meta.topHits.map((h) => [
                  h.name,
                  h.kind,
                  `${h.file}${h.startLine ? `#L${h.startLine}-${h.endLine}` : ''}`,
                  h.bm25Score,
                  h.vectorScore,
                  h.rerankProb ?? '-'
                ])
              }
            : {
                title: `Structural Graph Dependencies Linked to ${t.ticket || 'Selected Ticket'}`,
                headers: ['Layer', 'Linked Files / Symbols'],
                rows: [
                  ['Page Objects (via fixtures)', (slice.linkedPageObjects || []).join(', ') || 'None yet'],
                  ['Custom Fixtures', (slice.linkedFixtures || []).join(', ') || 'None yet'],
                  ['Test Data Modules', (slice.linkedData || []).join(', ') || 'None yet'],
                  ['Verified / Affected Specs', (slice.specs || []).slice(0, 5).join(', ') || 'None yet']
                ]
              },
          technicalParams: [
            { name: 'Allowed Corpora', value: 'Corpus 3 (class, method, fixture, data, util, test) + Corpus 2 (gotcha, domain_doc, exploration)' },
            { name: 'Duplicate Detection', value: 'Cosine similarity >= 0.85 against existing test chunks' },
            { name: 'Surgical Read Policy', value: 'NEVER read full files (#L1-end); use returned [Lstart-end] ranges' },
            { name: 'Token Budget', value: '2,600 tokens default outline budget' }
          ],
          inputs: ['Feature Keywords + Ticket Key', 'code-corpus.json', 'bm25-code.json', 'code.i8', 'graph-structural.json'],
          outputs: ['Reusable PO/Method/Fixture outlines with [L-L]', 'Duplicate Alerts', 'Affected Regression Specs'],
          cliCommand: `npm run rag:query -- --scope automation --ticket ${t.ticket || 'CTMQ-XX'} "<feature keywords>"`
        };
      },

      'sub-auto-bm25': () => map['engine-corpus-code'](),
      'sub-auto-vectors': () => ({
        title: 'code.i8 ONNX Vectors & Semantic Duplicate Guard (cos ≥ 0.85)',
        phases: ['p5', 'p6'],
        agent: 'context-engine',
        status: autoRagEv?.status || 'ready',
        whatItDoes:
          'Computes 384-dimensional local ONNX embeddings (Xenova/bge-small-en-v1.5) quantized to symmetric int8 (.context/code.i8) to retrieve semantically similar code symbols even when naming differs, and compares candidate test scenarios against existing tests (alerting when cosine >= 0.85).',
        whyWeBuiltIt:
          'Prevents silent test suite bloat where two tickets accidentally automate the same scenario under slightly different titles, while keeping vector search at 5–9ms offline in ~476 KB.',
        liveSummary: `${p5.corpora?.code?.vectors || 0} code vectors (${p5.corpora?.code?.diskKb || 0} KB) • ${autoRagEv?.ragDuplicates ?? 0} duplicate alerts on this ticket.`,
        liveMetrics: [
          { label: 'Code Vectors', value: String(p5.corpora?.code?.vectors || 0), sub: `${p5.corpora?.code?.diskKb || 0} KB on disk` },
          { label: 'Duplicate Threshold', value: `cos >= ${p6.duplicateCosineThreshold || 0.85}` },
          { label: 'Cache Reused', value: String(p5.corpora?.code?.reused || 0), sub: `${p5.corpora?.code?.embedded || 0} newly embedded` },
          { label: 'Cosine Precision Loss', value: '< 0.001', sub: 'vs float32 baseline' }
        ],
        technicalParams: [
          { name: 'Vector Store Binary', value: '.context/code.i8 + .context/code.i8.json' },
          { name: 'Query Prefix', value: 'BGE asymmetric query prefix (embedQuery vs embedBatch)' },
          { name: 'Incremental Reuse', value: 'SHA-256 contentHash skips re-embedding unchanged chunks' }
        ],
        inputs: ['AST Code Chunks', 'Query Embedding (384d)'],
        outputs: ['Top-K semantic code hits', 'Semantic Duplicate Alerts (>= 0.85)'],
        cliCommand: `npm run vectors:verify`
      }),
      'sub-auto-graph': () => map['engine-knowledge-graph'](),
      'sub-auto-rerank': () => map['sub-plan-rerank'](),

      'gotchas-check': () => ({
        title: 'DOM Gotchas Memory Bank & Selector Bandit Check',
        phases: ['p0-4', 'p8'],
        agent: 'script-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Consults context_docs/app_gotchas.md (distilled lessons from past RCA runs) AND .context/selector-bandit.jsonl (Beta-Binomial Bayesian locator reliability per Page Object) before authoring any locator or wait.',
        whyWeBuiltIt:
          'Turns past pain into permanent compound intelligence so the agent never repeats known traps (async modal hydration, strict-mode dialog nesting, id ASC reusable master data, fragile CSS selectors).',
        liveSummary: stepEvent?.message || `${arch.gotchasItems?.length || 0} active DOM gotchas + ${bandit.uniqueSelectors || 0} Bandit-tracked selectors (${bandit.overallReliabilityPct ?? 100}% reliability).`,
        liveMetrics: [
          { label: 'Active DOM Gotchas', value: String(arch.gotchasItems?.length || 0), sub: 'context_docs/app_gotchas.md' },
          { label: 'Bandit Selectors', value: String(bandit.uniqueSelectors || 0), sub: `${bandit.rockSolidCount || 0} rock-solid` },
          { label: 'Watch / Fragile', value: `${bandit.watchCount || 0} / ${bandit.fragileCount || 0}`, sub: 'Auto-flagged for upgrade' },
          { label: 'Avg Reliability', value: `${bandit.overallReliabilityPct ?? 100}%`, sub: 'Beta-Binomial posterior mean' }
        ],
        liveTable: {
          title: 'Recent Recorded DOM Gotchas (app_gotchas.md)',
          headers: ['#', 'Guardrail Title'],
          rows: (arch.gotchasItems || []).slice(-6).reverse().map((g) => [`#${g.id}`, g.title])
        },
        technicalParams: [
          { name: 'Gotchas File', value: 'context_docs/app_gotchas.md' },
          { name: 'Bandit Ledger', value: '.context/selector-bandit.jsonl (merge=union in .gitattributes)' },
          { name: 'Locator Preference', value: 'getByRole() > getByLabel() > getByTestId() > CSS fallback' }
        ],
        inputs: ['context_docs/app_gotchas.md', '.context/selector-bandit.jsonl'],
        outputs: ['Safe locator strategy & async timing guardrails for code-author'],
        cliCommand: `npm run bandit:summary`
      }),

      'sub-selector-bandit': () => ({
        title: 'Selector Bandit — Beta-Binomial / UCB1 Locator Reliability (Phase 8.2)',
        phases: ['p8'],
        agent: 'triage-agent',
        status: 'passed',
        whatItDoes:
          'Tracks pass/fail outcomes of every Page Object locator in .context/selector-bandit.jsonl and computes Bayesian Beta-Binomial posterior reliability + UCB1 confidence scores grouped by strategy (getByRole, getByLabel, getByTestId, CSS).',
        whyWeBuiltIt:
          'Gives agents quantitative proof of which selector strategies stay rock-solid vs which ones flake in CI, guiding locator selection and proactive hardening.',
        liveSummary: `Tracking ${bandit.uniqueSelectors || 0} selectors across ${(bandit.pageSummaries || []).length} pages — ${bandit.rockSolidCount || 0} rock-solid, ${bandit.watchCount || 0} watch, ${bandit.fragileCount || 0} fragile (${bandit.overallReliabilityPct ?? 100}% avg).`,
        liveMetrics: [
          { label: 'Unique Selectors', value: String(bandit.uniqueSelectors || 0) },
          { label: 'Rock-Solid', value: String(bandit.rockSolidCount || 0), sub: 'High posterior confidence' },
          { label: 'Watch / Fragile', value: `${bandit.watchCount || 0} / ${bandit.fragileCount || 0}` },
          { label: 'Avg Reliability', value: `${bandit.overallReliabilityPct ?? 100}%` }
        ],
        liveTable: (bandit.pageSummaries || []).length
          ? {
              title: 'Per-Page Locator Reliability (Top 8)',
              headers: ['Page Object / Spec', 'Selectors', 'Fragile', 'Watch', 'Avg Reliability'],
              rows: (bandit.pageSummaries || []).slice(0, 8).map((p) => [p.page, p.selectors, p.fragile, p.watch, `${p.avgReliabilityPct}%`])
            }
          : null,
        technicalParams: [
          { name: 'Model', value: 'Beta-Binomial posterior mean (alpha=wins+1, beta=losses+1) + UCB1' },
          { name: 'Auto-Capture Hook', value: 'utils/telemetryReporter.ts on every Playwright run' },
          { name: 'Git Merge Strategy', value: '.context/selector-bandit.jsonl merge=union in .gitattributes' }
        ],
        inputs: ['Playwright test results + Page Object locator catalog'],
        outputs: ['.context/selector-bandit.jsonl', 'Dashboard Intelligence Bandit Table'],
        cliCommand: `npm run bandit:sync && npm run bandit:summary`
      }),

      'code-author': () => ({
        title: 'TC Triage, POM Reuse, Hybrid apiSeeder & Tagged Spec Authoring',
        phases: ['p0-4', 'p8', 'p9'],
        agent: 'script-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Applies the Mandatory Triage & Segregation Gate (consolidating Jira TCs into lean standalone/loop-driven tests, never 1:1 bloat), extends Page Objects in pages/, externalizes data in test-data/, uses Hybrid REST apiSeeder + LIFO cleanup, and tags specs with @regression, @CTMQ-*, @module:<domain> (and @critical when applicable).',
        whyWeBuiltIt:
          'Keeps the Playwright suite fast, DRY, maintainable, and cleanly sliceable in Jenkins CI by module/criticality without violating Rule 0.',
        liveSummary: stepEvent?.message || `Authored lean tagged Playwright spec & Page Object extensions.`,
        liveMetrics: [
          { label: 'Automated Tests', value: t.testsAutomated ? `${t.testsAutomated} tests` : 'Pending' },
          { label: 'DRY Methods Reused', value: String(t.reusedMethods || 0), sub: `${t.dryReusePct || 0}% reuse` },
          { label: 'api/ Modules', value: `${p8.apiModules?.length || 5} typed clients`, sub: 'REST-only seeding' },
          { label: 'Tag Compliance', value: p9.tagMatrix ? `${p9.tagMatrix.moduleTaggedSpecs}/${p9.tagMatrix.totalSpecs}` : 'N/A', sub: p9.tagMatrix?.compliant ? '100% compliant' : 'Needs sync' }
        ],
        technicalParams: [
          { name: 'Anti-Bloat Gate', value: 'Bundle visibility checks & parameterize matrices; skip manual-only / already-automated TCs' },
          { name: 'Fixture Rule', value: 'Always import test/expect from ../../fixtures/customFixtures' },
          { name: 'Tag Matrix', value: '@module:<domain> + @regression/@smoke + @CTMQ-* (+ @critical)' }
        ],
        inputs: ['Manual QA Ground-Truth Report', 'Script-Scoped RAG Outline', 'Gotchas & Bandit'],
        outputs: ['pages/*.ts', 'test-data/*.ts', 'fixtures/customFixtures.ts', 'tests/<module>/*.spec.ts'],
        cliCommand: `npm run tags:sync && npm run tags:audit`
      }),

      'sub-api-seeder': () => ({
        title: 'Hybrid REST API Seeding (api/ + apiSeeder Fixture) & LIFO Cleanup (Phase 8.4)',
        phases: ['p8'],
        agent: 'script-agent',
        status: 'passed',
        whatItDoes:
          'Provides typed REST API clients under api/ (BaseApiClient, AdminLookupApi, EntitiesApi, ApiSeeder) exposed via the apiSeeder fixture in customFixtures.ts. Seeds test prerequisites via fast HTTP calls and auto-registers created IDs in TestCleanup for reverse-order (LIFO) REST DELETE teardown.',
        whyWeBuiltIt:
          'Eliminates slow multi-page UI setup clicks (3–5x faster specs) while staying 100% compliant with Rule 0 (zero direct database writes or deletes; gracefully skips 405 Method Not Allowed).',
        liveSummary: `${p8.apiModules?.length || 5} typed API modules active: ${(p8.apiModules || []).join(', ')}.`,
        liveMetrics: [
          { label: 'API Modules', value: String(p8.apiModules?.length || 5), sub: 'Indexed in Corpus 3' },
          { label: 'Cleanup Order', value: 'LIFO (Reverse)', sub: 'Runs on pass AND fail' },
          { label: 'DB Writes Allowed', value: '0 (FORBIDDEN)', sub: 'Rule 0 lint-arch enforced' },
          { label: 'Missing DELETE (405)', value: 'Graceful Skip', sub: 'Never falls back to SQL' }
        ],
        technicalParams: [
          { name: 'Modules', value: (p8.apiModules || []).map((f) => `api/${f}`).join(', ') },
          { name: 'Fixture Name', value: 'apiSeeder + cleanup in fixtures/customFixtures.ts' },
          { name: 'Rule 0 Enforcement', value: 'lint-arch.js fails closed if any api/ file imports pg' }
        ],
        inputs: ['Authenticated APIRequestContext', 'Test prerequisite payloads'],
        outputs: ['Seeded Staging Entities via REST', 'Auto-tracked LIFO Cleanup handles'],
        cliCommand: `npm run phase8:verify`
      }),

      'sub-tag-matrix': () => ({
        title: 'Extended Tagging Matrix & Auditor (Phase 9.3)',
        phases: ['p9'],
        agent: 'script-agent',
        status: p9.tagMatrix?.compliant ? 'passed' : 'failed',
        whatItDoes:
          'Standardizes and audits Playwright tags across every spec under tests/<module>/ enforcing @module:<domain> on 100% of specs plus @critical on core release-blocking suites alongside @smoke, @regression, and @CTMQ-*.',
        whyWeBuiltIt:
          'Enables fast Jenkins CI slicing ("By Tag", "@critical", "@module:orders") and guarantees no domain spec is silently dropped from module or smoke runs.',
        liveSummary: p9.tagMatrix
          ? `${p9.tagMatrix.moduleTaggedSpecs}/${p9.tagMatrix.totalSpecs} specs @module-tagged • ${p9.tagMatrix.criticalSpecs} @critical • ${p9.tagMatrix.smokeSpecs} @smoke • ${p9.tagMatrix.regressionSpecs} @regression.`
          : 'Audits Playwright tag compliance across tests/.',
        liveMetrics: [
          { label: '@module Compliance', value: p9.tagMatrix ? `${p9.tagMatrix.moduleTaggedSpecs}/${p9.tagMatrix.totalSpecs}` : 'N/A', sub: p9.tagMatrix?.compliant ? '100% PASS' : 'MISSING' },
          { label: '@critical Suites', value: String(p9.tagMatrix?.criticalSpecs || 0), sub: 'Release-blocking paths' },
          { label: '@smoke Suites', value: String(p9.tagMatrix?.smokeSpecs || 0) },
          { label: '@regression Suites', value: String(p9.tagMatrix?.regressionSpecs || 0) }
        ],
        liveTable: p9.tagMatrix?.byModule
          ? {
              title: 'Specs per @module:<domain> Tag',
              headers: ['Module Tag', 'Spec Count'],
              rows: Object.entries(p9.tagMatrix.byModule)
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => [k, v])
            }
          : null,
        technicalParams: [
          { name: 'Script', value: 'scripts/sharding/tag-matrix.js' },
          { name: 'Gate Integration', value: 'Mechanically checked by scripts/verify/lint-arch.js inside ctx:gate' }
        ],
        inputs: ['tests/**/*.spec.ts'],
        outputs: ['100% tagged Playwright specs'],
        cliCommand: `npm run tags:sync && npm run tags:audit`
      }),

      // ==================== STAGE 5: VERIFY ====================
      'playwright-run': () => ({
        title: 'Worker-Safe Auth Setup & Playwright Suite Execution',
        phases: ['p0-4', 'p8', 'p9'],
        agent: 'script-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Executes tests/setup/auth.setup.ts once to persist immutable .auth/admin.json, then runs the ticket spec AND all graph-linked affected regression specs in parallel workers. utils/telemetryReporter.ts streams live results to this dashboard while auto-recording Wins/Counter-Examples into experience-store.jsonl, locator stats into selector-bandit.jsonl, and EWMA durations into test-timings.json.',
        whyWeBuiltIt:
          'Eliminates parallel cookie-file write races (Phase 9.1), validates zero regressions across graph-impacted specs, and feeds the continuous learning + LPT sharding ledgers automatically.',
        liveSummary: stepEvent?.message || `Tests passed: ${t.testsPassedFinal || 0}/${t.testsAutomated || 0}`,
        liveMetrics: [
          { label: 'Final Pass Rate', value: `${t.testsPassedFinal || 0}/${t.testsAutomated || 0}`, sub: `1st-run: ${t.testsPassedFirstRun || 0}/${t.testsAutomated || 0}` },
          { label: 'Auth StorageState', value: p9.authSetup?.exists ? '.auth/admin.json ✓' : 'Missing', sub: 'Immutable read-only per worker' },
          { label: 'Reporters Active', value: 'Monocart + JUnit + Telemetry' },
          { label: 'Total Suite Duration', value: `${t.stageMinutes?.playwright || 0} min` }
        ],
        technicalParams: [
          { name: 'Setup Project', value: 'tests/setup/auth.setup.ts -> .auth/admin.json' },
          { name: 'Live Telemetry Hook', value: 'utils/telemetryReporter.ts -> .context/telemetry/*.jsonl' },
          { name: 'Learning Hooks', value: 'Auto-updates experience-store.jsonl, selector-bandit.jsonl & test-timings.json' }
        ],
        inputs: ['Ticket Spec + graph:affected Regression Specs', '.auth/admin.json'],
        outputs: ['Monocart HTML Report', 'reports/test-summary.json', 'Experience Store + Bandit + EWMA Timings'],
        cliCommand: `npx playwright test ${(slice.specs || []).slice(0, 2).join(' ') || 'tests/<module>/<feature>.spec.ts'}`
      }),

      'sub-auth-setup': () => ({
        title: 'Worker-Safe Auth Setup Project (.auth/admin.json) — Phase 9.1',
        phases: ['p9'],
        agent: 'playwright',
        status: p9.authSetup?.exists ? 'passed' : 'waiting',
        whatItDoes:
          'Runs tests/setup/auth.setup.ts once before chromium workers start, authenticating once and writing atomic per-role storageState (.auth/admin.json). Parallel workers and Docker shards mount .auth:ro read-only while unauthenticated security tests stay isolated.',
        whyWeBuiltIt:
          'Legacy shared mutable .auth_cookies.json caused parallel worker race conditions and intermittent 401 flakes under high concurrency or Docker sharding.',
        liveSummary: p9.authSetup?.exists
          ? `.auth/admin.json active (${p9.authSetup.sizeKb} KB, updated ${p9.authSetup.updatedAt?.slice(0, 19).replace('T', ' ')}).`
          : 'Run npm run auth:setup to generate .auth/admin.json.',
        liveMetrics: [
          { label: 'Storage State File', value: '.auth/admin.json', sub: p9.authSetup?.exists ? 'Present ✓' : 'Not generated' },
          { label: 'File Size', value: `${p9.authSetup?.sizeKb || 0} KB` },
          { label: 'Docker Mount Mode', value: '.auth:ro (Read-Only)', sub: 'Zero write contention' },
          { label: 'Setup Spec', value: 'tests/setup/auth.setup.ts' }
        ],
        technicalParams: [
          { name: 'Helper', value: 'utils/authStorage.ts (atomic rename write)' },
          { name: 'Playwright Project Dependency', value: 'chromium depends on setup project' }
        ],
        inputs: ['.env Admin Credentials', 'Render Staging /login'],
        outputs: ['Immutable .auth/admin.json'],
        cliCommand: `npm run auth:setup`
      }),

      'sub-experience-store': () => ({
        title: 'Auto-Captured Experience Store & EWMA Timing Ledger (Phases 8.2 & 9.2)',
        phases: ['p8', 'p9'],
        agent: 'telemetry-reporter',
        status: 'passed',
        whatItDoes:
          'Every Playwright run automatically appends content-addressed winning exemplars (kind: win) and failure/flake counter-examples (kind: counter_example) to .context/experience-store.jsonl (secret-redacted, git merge=union) AND updates Exponentially Weighted Moving Average (EWMA alpha=0.3) spec durations in .context/test-timings.json.',
        whyWeBuiltIt:
          'Builds a flake leaderboard for automatic quarantine (>= 3 incidents), gives triage-agent historical failure context, and keeps Greedy LPT sharding balanced automatically as specs evolve.',
        liveSummary: `${exp.totalRecords || 0} experience records (${exp.wins || 0} wins, ${exp.counterExamples || 0} counter-examples, ${exp.winRatePct ?? 100}% win rate) • ${p9.timings?.trackedSpecs || 0} specs tracked in EWMA timings.`,
        liveMetrics: [
          { label: 'Total Records', value: String(exp.totalRecords || 0), sub: `${exp.uniqueSpecs || 0} specs` },
          { label: 'Wins / Counter-Ex', value: `${exp.wins || 0} / ${exp.counterExamples || 0}`, sub: `${exp.winRatePct ?? 100}% win rate` },
          { label: 'EWMA Tracked Specs', value: String(p9.timings?.trackedSpecs || 0), sub: `alpha = ${p9.timings?.ewmaAlpha || 0.3}` },
          { label: 'Flake Quarantine List', value: String(gov.quarantine?.count || 0), sub: `Threshold >= ${gov.policy?.quarantineThreshold || 3}` }
        ],
        technicalParams: [
          { name: 'Experience Store', value: '.context/experience-store.jsonl (secret-redacted, merge=union)' },
          { name: 'EWMA Formula', value: 'newAvg = 0.3 * observedMs + 0.7 * prevAvgMs' },
          { name: 'Timings Ledger', value: '.context/test-timings.json' }
        ],
        inputs: ['Playwright onTestEnd / onEnd hooks in utils/telemetryReporter.ts'],
        outputs: ['.context/experience-store.jsonl', '.context/test-timings.json'],
        cliCommand: `npm run shard:sync`
      }),

      'rca-heal': () => ({
        title: 'RCA, Headless Failure Classifier, Self-Heal Governor & Diff Guard (Phase 8.1)',
        phases: ['p8'],
        agent: 'script-agent / triage-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Whenever ANY ticket or regression test fails, runs triage:analyze (classifying into AUTOMATION_ISSUE, FLAKY_TEST, REAL_APP_BUG, or ENV_INFRA with Graph + Gotchas + Experience correlation), checks Self-Heal Governor budgets, fixes ONLY automation defects, and validates the git diff via triage:check-diff before re-running 100% of the suite. Halts immediately on REAL_APP_BUG.',
        whyWeBuiltIt:
          'Replaces unbounded AI retry loops with deterministic circuit-breakers and mechanical proof that self-healing NEVER weakens, deletes, or skips business assertions.',
        liveSummary:
          stepEvent?.status === 'repaired'
            ? `Auto-repaired in ${stepEvent.rcaAttempt || 1} attempt(s): ${stepEvent.message}`
            : stepEvent?.status === 'skipped'
            ? `Skipped cleanly: 100% first-run pass rate across ticket + affected suite.`
            : stepEvent?.message || 'Armed & ready if any Playwright test fails.',
        liveMetrics: [
          { label: 'RCA Status', value: (stepEvent?.status || 'waiting').toUpperCase(), sub: stepEvent?.rcaAttempt ? `Attempt #${stepEvent.rcaAttempt}` : '0 retries' },
          { label: 'Heal Budget', value: `${gov.healsAttempted || 0}/${gov.policy?.maxHealsPerRun || 3}`, sub: `Max ${(gov.policy?.maxHealMsPerRun || 300000) / 1000}s/run` },
          { label: 'No-Progress Stop', value: `${gov.consecutiveNoProgress || 0}/${gov.policy?.noProgressLimit || 2}`, sub: 'Circuit breaker' },
          { label: 'Diff Guard', value: 'STRICT ACTIVE', sub: '0 assertion downgrades' }
        ],
        liveTable: {
          title: 'Mechanical Assertion-Integrity Diff Guard Rules (triage:check-diff)',
          headers: ['Forbidden Anti-Pattern Blocked by Diff Guard'],
          rows: (p8.diffGuardForbidden || []).map((r) => [r])
        },
        technicalParams: [
          { name: 'Failure Classifier', value: 'scripts/triage/analyze-failures.js (4 categories)' },
          { name: 'Governor Policy', value: `maxHeals=3, maxHealMs=300000, noProgressLimit=2, quarantineThreshold=3` },
          { name: 'Real App Bug Rule', value: 'Governor strictly FORBIDS healing REAL_APP_BUG -> halts workflow' }
        ],
        inputs: ['reports/test-summary.json', 'graph-structural.json', 'app_gotchas.md', 'experience-store.jsonl'],
        outputs: ['reports/triage-report.json & .md', 'Verified Automation Fix (or Halted Bug Report)'],
        cliCommand: `npm run triage:analyze && npm run triage:governor && npm run triage:check-diff`
      }),

      'sub-triage-classify': () => map['rca-heal'](),
      'sub-heal-governor': () => map['rca-heal'](),
      'sub-diff-guard': () => map['rca-heal'](),

      'corpus-sync': () => ({
        title: '3-Corpus Re-Index, BM25F, ONNX int8 Vectorize, Partitioned Graphs & Tags Sync',
        phases: ['p5', 'p6', 'p9'],
        agent: 'script-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Runs tags:sync + tags:audit + index:sync (~0.8s offline) to rebuild all 3 corpora (Jira, Docs, TS Code AST) with index-time secret redaction, refresh Okapi BM25F indexes, incrementally update local 384d ONNX int8 binary vector stores (reusing unchanged SHA-256 contentHashes), and regenerate both Partitioned Knowledge Graphs.',
        whyWeBuiltIt:
          'Ensures the very next ticket immediately inherits every new Page Object, method, fixture, gotcha, test plan, and graph dependency created by this ticket — compounding intelligence automatically.',
        liveSummary:
          stepEvent?.message ||
          `${p5.totalChunks || 0} chunks, ${p5.totalVectors || 0} int8 vectors (${p5.totalVectorDiskKb || 0} KB), ${(p6.structuralGraph?.totalNodes || 0) + (p6.ticketsGraph?.totalNodes || 0)} graph nodes synced.`,
        liveMetrics: [
          { label: 'Total Chunks', value: String(p5.totalChunks || 0), sub: `Jira ${p5.corpora?.jira?.chunks || 0} • Docs ${p5.corpora?.docs?.chunks || 0} • Code ${p5.corpora?.code?.chunks || 0}` },
          { label: 'BM25F Total Terms', value: (p5.totalBm25Terms || 0).toLocaleString(), sub: '3 inverted indexes' },
          { label: 'int8 Binary Vectors', value: `${p5.totalVectors || 0} (${p5.totalVectorDiskKb || 0} KB)`, sub: 'bge-small 384d' },
          { label: 'Secrets Redacted', value: String(p5.totalRedactions || 0), sub: 'redact.js at index time' }
        ],
        liveTable: {
          title: '3-Corpus Sync Breakdown',
          headers: ['Corpus', 'Chunks', 'BM25F Vocab', 'int8 Vectors', 'Disk KB', 'Cache Reused'],
          rows: [
            ['Corpus 1: Jira & Plans', p5.corpora?.jira?.chunks || 0, p5.corpora?.jira?.bm25Vocab || 0, p5.corpora?.jira?.vectors || 0, p5.corpora?.jira?.diskKb || 0, p5.corpora?.jira?.reused || 0],
            ['Corpus 2: Docs & Gotchas', p5.corpora?.docs?.chunks || 0, p5.corpora?.docs?.bm25Vocab || 0, p5.corpora?.docs?.vectors || 0, p5.corpora?.docs?.diskKb || 0, p5.corpora?.docs?.reused || 0],
            ['Corpus 3: TS AST Code', p5.corpora?.code?.chunks || 0, p5.corpora?.code?.bm25Vocab || 0, p5.corpora?.code?.vectors || 0, p5.corpora?.code?.diskKb || 0, p5.corpora?.code?.reused || 0]
          ]
        },
        technicalParams: [
          { name: 'Orchestrator Script', value: 'scripts/context-engine/build-all.js --sync' },
          { name: 'Incremental Vector Reuse', value: 'SHA-256 contentHash skips unchanged chunks (~0.8s sync)' },
          { name: 'Secret Redaction', value: 'scripts/verify/redact.js strips passwords/tokens/DB URLs before writing' }
        ],
        inputs: ['pages/, tests/, fixtures/, test-data/, utils/, api/', 'context_docs/', 'test-plans/', '.context/jira-raw-cache.json'],
        outputs: ['3 Corpus JSONs', '3 BM25F JSONs', '3 .i8 + .i8.json Vector Stores', 'graph-structural.json & graph-tickets.json'],
        cliCommand: `npm run tags:sync && npm run tags:audit && npm run index:sync`
      }),

      'sub-sync-corpora': () => map['corpus-sync'](),
      'sub-sync-vectors': () => map['engine-vectors-rerank'](),
      'sub-sync-graphs': () => map['engine-knowledge-graph'](),

      'ctx-gate': () => ({
        title: 'Fail-Closed Quality Gate (ctx:gate --with-eval) & 24-Query RAG Golden Eval (Phase 7)',
        phases: ['p7'],
        agent: 'script-agent',
        status: p7.ctxGate?.passed ? 'passed' : 'failed',
        whatItDoes:
          'Executes all 5 mechanical fail-closed validators in sequence: (1) secret-scan --strict, (2) verify-anchors (all corpus/graph file+line anchors & doc links), (3) lint-arch (Rule 0 Read-Only DB, POM inheritance, customFixtures, @module:* tags, no test.only/hard sleeps), (4) context-health-check (14 .context/ artifacts fresh & vector-aligned), and (5) rag-eval-guard (24-query Golden Eval + Lexical Grounding Guard appended to rag-eval-history.jsonl). Exits non-zero immediately on ANY failure.',
        whyWeBuiltIt:
          'Replaces human memory and prompt reminders with mechanical, fail-closed CI & pre-PR enforcement — ensuring secrets never leak, RAG quality never regresses, and GEMINI.md rules stay 100% green.',
        liveSummary: p7.ctxGate
          ? `ctx:gate Result: ${p7.ctxGate.passed ? 'PASSED' : 'BLOCKED'} (${p7.ctxGate.passedCount}/${p7.ctxGate.totalCount} validators) • RAG Guard ${evalG.passedCount || 0}/${evalG.totalChecks || 0}.`
          : 'Fail-closed 5-validator mechanical gate.',
        liveMetrics: [
          { label: 'Validators Passed', value: `${p7.ctxGate?.passedCount || 0}/${p7.ctxGate?.totalCount || 5}`, sub: p7.ctxGate?.passed ? 'ALL GREEN ✓' : 'BLOCKED' },
          { label: 'RAG Recall@8 / nDCG@8', value: `${pct(evalM.recallAt8)} / ${pct(evalM.ndcgAt8)}`, sub: `MRR ${pct(evalM.mrr)}` },
          { label: 'Lexical Grounding', value: pct(evalM.meanLexicalGrounding), sub: `Floor >= 45%` },
          { label: 'ABSTAIN F1', value: pct(evalM.abstentionF1), sub: `0 false • 0 OOD • 0 net calls` }
        ],
        liveTable: {
          title: 'Live 5/5 Mechanical Validator Results (ctx:gate --with-eval)',
          headers: ['Validator', 'Live Output', 'Time', 'Status'],
          rows: (p7.ctxGate?.validators || []).map((v) => [v.label, v.detail, `${v.elapsedMs}ms`, v.passed ? '✓ PASS' : '✗ FAIL'])
        },
        technicalParams: [
          { name: 'Entrypoint', value: 'scripts/verify/ctx-gate.js (--with-eval)' },
          { name: 'Golden Eval Set', value: 'scripts/context-engine/eval/golden-set.json (8 planning, 10 automation, 6 OOD traps)' },
          { name: 'Trend Persistence', value: '.context/rag-eval-history.jsonl + .context/rag-eval-report.json' },
          { name: 'CI Integration', value: 'Runs in Jenkins Stage 2 (<30s fail-closed gate before spawning shards)' }
        ],
        inputs: ['Entire Repository', '.context/ (14 artifacts)', 'eval/golden-set.json (24 queries)'],
        outputs: ['Fail-closed PASS/FAIL exit code', '.context/rag-eval-report.json', '.context/rag-eval-history.jsonl'],
        cliCommand: `npm run ctx:gate -- --with-eval`
      }),

      'sub-ctx-secrets': () => map['ctx-gate'](),
      'sub-ctx-anchors': () => map['ctx-gate'](),
      'sub-ctx-lint': () => map['ctx-gate'](),
      'sub-ctx-health': () => map['ctx-gate'](),

      'sub-rag-eval': () => ({
        title: '24-Query RAG Golden Eval Suite & Lexical Grounding Guard (Phase 7.1)',
        phases: ['p7'],
        agent: 'context-engine',
        status: evalG.passed ? 'passed' : 'failed',
        whatItDoes:
          'Benchmarks Hybrid RAG across 24 graded queries (8 planning, 10 automation, 6 out-of-domain ABSTAIN traps) measuring Recall@8, nDCG@8, MRR, Lexical Grounding, ABSTAIN F1, planning→code leak count, and zero query-time network calls.',
        whyWeBuiltIt:
          'Prevents silent retrieval regressions when tuning weights, chunking, or models — every check has a hard mechanical floor enforced by ctx:gate --with-eval.',
        liveSummary: `${evalG.passedCount || 0}/${evalG.totalChecks || 9} checks PASSED in ${intel.ragEval?.elapsedMs || 0}ms (Recall@8=${pct(evalM.recallAt8)}, nDCG@8=${pct(evalM.ndcgAt8)}, MRR=${pct(evalM.mrr)}, ABSTAIN F1=${pct(evalM.abstentionF1)}).`,
        liveMetrics: [
          { label: 'Recall@8', value: pct(evalM.recallAt8), sub: 'Floor >= 75%' },
          { label: 'nDCG@8', value: pct(evalM.ndcgAt8), sub: 'Floor >= 65%' },
          { label: 'MRR', value: pct(evalM.mrr), sub: 'Floor >= 70%' },
          { label: 'Lexical Grounding', value: pct(evalM.meanLexicalGrounding), sub: 'Floor >= 45%' }
        ],
        liveTable: (evalG.checks || []).length
          ? {
              title: 'All 9 Grounding Guard Checks (.context/rag-eval-report.json)',
              headers: ['Guard Check', 'Actual', 'Threshold', 'Result'],
              rows: (evalG.checks || []).map((c) => [c.name, c.actual, c.expected, c.pass ? '✓ PASS' : '✗ FAIL'])
            }
          : null,
        technicalParams: [
          { name: 'Eval Script', value: 'scripts/context-engine/eval-retrieval.js' },
          { name: 'Tuning Sweeps', value: 'npm run rag:sweep:weights & npm run rag:sweep:abstain' },
          { name: 'History Log', value: '.context/rag-eval-history.jsonl (graphed in Intelligence tab)' }
        ],
        inputs: ['eval/golden-set.json (24 queries)', 'All 3 Corpora + ONNX Models + Graphs'],
        outputs: ['.context/rag-eval-report.json', '.context/rag-eval-history.jsonl'],
        cliCommand: `npm run rag:eval`
      }),

      // ==================== STAGE 6: SHIP & CI/CD ====================
      'ci-select': () => ({
        title: 'Greedy LPT Shard Planner & RAG PR Impact Selector (Phases 9.2 & 10)',
        phases: ['p9', 'p10'],
        agent: 'ci-engine',
        status: p9.sharding ? 'passed' : 'waiting',
        whatItDoes:
          'Combines Knowledge Graph impact resolution (affected-specs.js --git-diff + @critical/@smoke safety net) with Greedy LPT (Longest Processing Time first) bin-packing backed by EWMA-smoothed .context/test-timings.json to distribute specs across N parallel shards with near-1.00x balance.',
        whyWeBuiltIt:
          'Naive alphabetical sharding causes 2–3x straggler shards; Greedy LPT packs 43 specs into 4 shards at ' +
          (p9.sharding?.balanceRatio || '1.006') +
          'x ratio, while PR Impact cuts PR CI runtime dramatically without sacrificing regression coverage.',
        liveSummary: `4-Shard LPT Balance Ratio: ${p9.sharding?.balanceRatio || 'N/A'}x across ${p9.sharding?.totalSpecs || 0} specs (${p9.sharding?.totalTests || 0} tests) • ${p10.prImpact?.totalAffected || 0} specs directly linked to ${t.ticket}.`,
        liveMetrics: [
          { label: 'LPT Balance Ratio', value: `${p9.sharding?.balanceRatio || 'N/A'}x`, sub: 'Max / Avg shard time (ideal 1.00x)' },
          { label: 'Full Suite Specs', value: `${p9.sharding?.totalSpecs || 0} specs`, sub: `${p9.sharding?.totalTests || 0} tests` },
          { label: `${t.ticket} Impacted`, value: `${p10.prImpact?.totalAffected || 0} specs`, sub: `Direct ${p10.prImpact?.directCount || 0} + Trans ${p10.prImpact?.transitiveCount || 0}` },
          { label: 'Max / Min Shard', value: `${p9.sharding?.maxShardSec || 0}s / ${p9.sharding?.minShardSec || 0}s` }
        ],
        liveTable: p9.sharding?.shards?.length
          ? {
              title: 'Live 4-Shard Greedy LPT Plan (from EWMA .context/test-timings.json)',
              headers: ['Shard', 'Specs', 'Est. Duration', 'Sample Assigned Specs'],
              rows: p9.sharding.shards.map((s) => [`Shard ${s.shardIndex}/4`, s.specCount, `${s.estimatedSec}s`, s.sampleSpecs.join(', ')])
            }
          : null,
        technicalParams: [
          { name: 'Selector Modes', value: 'PR Impact (RAG Git-Diff + @smoke), By Tag, By Spec/Folder, Grep, Nightly Full' },
          { name: 'Bin-Packing Algorithm', value: 'Greedy LPT sorted descending by EWMA duration (alpha=0.3)' },
          { name: 'Output Manifest', value: '.ci-shard-plan.json (consumed by ci:run-shard in Jenkins Stage 4)' }
        ],
        inputs: ['git diff vs origin/main', 'graph-structural.json + graph-tickets.json', '.context/test-timings.json'],
        outputs: ['.ci-shard-plan.json', 'Balanced parallel shard spec lists'],
        cliCommand: `npm run ci:select -- --mode "PR Impact (RAG Git-Diff + @smoke)" --shards 4 --base origin/main`
      }),

      'raise-pr': () => ({
        title: 'Commit, Push & Raise Pull Request — git-agent',
        phases: ['p0-4'],
        agent: 'git-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Verifies clean staged automation assets (zero secrets/probes), creates a Conventional Commit (test(CTMQ-XX): ...), pushes the feature branch, opens a GitHub Pull Request via gh CLI, and comments the PR URL + execution summary onto the Jira sub-task.',
        whyWeBuiltIt:
          'Executes ONLY after 100% test pass + 5/5 ctx:gate + triage:check-diff pass, guaranteeing every PR is audit-ready and traceable in Jira.',
        liveSummary: stepEvent?.message || `PR Status: ${t.prNumber || 'PENDING'}`,
        liveMetrics: [
          { label: 'Pull Request', value: t.prNumber || 'PENDING' },
          { label: 'Branch', value: t.branch || state.gitInfo?.branch || 'N/A' },
          { label: 'Duration', value: stepEvent?.durationSec ? `${stepEvent.durationSec}s` : 'N/A' },
          { label: 'Pre-PR Gate', value: p7.ctxGate?.passed ? '5/5 ctx:gate ✓' : 'Check Gate' }
        ],
        technicalParams: [
          { name: 'Commit Format', value: 'Conventional Commits (feat:, test:, fix:, refactor:, chore:)' },
          { name: 'PR CLI', value: 'gh pr create --base main --head <branch>' }
        ],
        inputs: ['Verified POs, Specs, Test Data, Test Plans, Synced .context/'],
        outputs: ['GitHub Pull Request targeting main', 'Jira Sub-task PR comment'],
        cliCommand: `Raise PR ${t.ticket || 'CTMQ-XX'}`
      }),

      'jira-close': () => ({
        title: 'QA Sub-task Closure, Sibling Audit & Parent Closure (CL) — jira-agent',
        phases: ['p0-4'],
        agent: 'jira-agent',
        status: stepEvent?.status || 'waiting',
        whatItDoes:
          'Self-assigns parent ticket and sub-task, transitions "QA Testing Antigravity" to Done, audits ALL sibling sub-tasks (halting parent closure if any sibling is still open), and transitions the parent ticket to Completed/Done only when all siblings are Done.',
        whyWeBuiltIt:
          'Automates Jira hygiene while strictly enforcing release-governance policy (never prematurely closing a parent story with unfinished dev/review sub-tasks).',
        liveSummary: stepEvent?.message || `Manages ${slice.subtasks?.[0] || 'QA Sub-task'} & ${t.ticket} closure.`,
        liveMetrics: [
          { label: 'Parent Ticket', value: t.ticket || 'N/A' },
          { label: 'QA Sub-task', value: slice.subtasks?.[0] || 'QA Testing Antigravity' },
          { label: 'Sibling Audit', value: stepEvent?.status === 'passed' ? 'All Done ✓' : stepEvent?.status === 'failed' ? 'Open Siblings' : 'Pending' },
          { label: 'Duration', value: stepEvent?.durationSec ? `${stepEvent.durationSec}s` : 'N/A' }
        ],
        technicalParams: [
          { name: 'MCP Tools', value: 'atlassianUserInfo, editJiraIssue, transitionJiraIssue' },
          { name: 'Governance Guard', value: 'Halts parent closure if any sibling statusCategory.key !== "done"' }
        ],
        inputs: ['PR URL', 'Parent Ticket & Sibling Sub-task states'],
        outputs: ['Completed QA Sub-task', 'Closed Parent Ticket (if all siblings Done)'],
        cliCommand: `CL ${t.ticket || 'CTMQ-XX'}`
      }),

      'jenkins-ci': () => ({
        title: 'Jenkins 6-Stage Docker CI/CD Pipeline & Unified Notifications (Phases 9.4 & 10)',
        phases: ['p9', 'p10'],
        agent: 'jenkins-ci',
        status: p10.jenkinsfileExists ? 'passed' : 'waiting',
        whatItDoes:
          'Executes the full 6-stage Jenkinsfile on PRs, merges to main, nightly schedules, or manual parameter runs: optional Docker image build (non-root playwright:v1.49.0-noble), <30s fail-closed Stage 2 gate (tsc + ctx:gate + triage:check-diff), staging wake-up + worker-safe auth:setup + RAG PR Impact selection, parallel LPT shards outputting blob reports, unified report:merge + headless triage:analyze, and safe post-order publishing (JUnit → Monocart HTML → Archive → Slack Block Kit / Jira ADF notify.js).',
        whyWeBuiltIt:
          'Brings every local AI & context-engineering guardrail into reproducible, horizontally scalable CI/CD with zero flaky cookie races and instant actionable triage alerts.',
        liveSummary: `Jenkinsfile 6 stages wired • Docker (${p9.docker?.baseImage || 'playwright:v1.49.0-noble'}) • LPT ${p9.sharding?.balanceRatio || '1.00'}x • Notify: Slack(${p10.notifications?.slackConfigured ? 'ON' : 'dry-run'}) / Jira(${p10.notifications?.jiraConfigured ? 'ON' : 'dry-run'}).`,
        liveMetrics: [
          { label: 'CI Stages', value: `${p10.stages?.length || 6} Stages`, sub: 'Fail-closed Stage 2' },
          { label: 'Docker Runtime', value: p9.docker?.dockerfile ? 'Ready ✓' : 'Missing', sub: '5 Compose services' },
          { label: 'Blob Merge Config', value: p9.docker?.mergeConfig ? 'merge.config.ts ✓' : 'Missing', sub: 'Monocart + JUnit + JSON' },
          { label: 'Latest Summary', value: p10.latestTestSummary ? `${p10.latestTestSummary.passed}/${p10.latestTestSummary.total}` : 'N/A', sub: 'reports/test-summary.json' }
        ],
        liveTable: {
          title: '6-Stage Jenkins CI/CD Pipeline (Jenkinsfile)',
          headers: ['Stage', 'Name', 'Executed Commands / Pipeline Logic'],
          rows: (p10.stages || []).map((s) => [s.id, s.name, s.cmd])
        },
        technicalParams: [
          { name: 'Docker Image', value: p9.docker?.baseImage || 'mcr.microsoft.com/playwright:v1.49.0-noble (non-root)' },
          { name: 'Compose Services', value: (p9.docker?.services || []).join(', ') },
          { name: 'Shard Runner', value: 'scripts/ci/run-shard.js (USE_DOCKER=true mounts .auth:ro + PW_BLOB_REPORT=true)' },
          { name: 'Notifier', value: 'scripts/ci/notify.js (Slack Block Kit + Jira Cloud ADF, safe no-op if unconfigured)' }
        ],
        inputs: ['GitHub PR / Push / Nightly Trigger', 'Jenkinsfile Parameters', 'Dockerfile & docker-compose.yml'],
        outputs: ['Merged Monocart HTML & JUnit XML', 'reports/triage-report.md', 'Slack & Jira Notifications'],
        cliCommand: `npm run phase10:verify && npm run ci:notify -- --dry-run`
      }),

      'sub-jenkins-s1': () => map['jenkins-ci'](),
      'sub-jenkins-s2': () => map['ctx-gate'](),
      'sub-jenkins-s3': () => map['ci-select'](),
      'sub-jenkins-s4': () => map['ci-select'](),
      'sub-jenkins-s5': () => map['rca-heal'](),
      'sub-jenkins-s6': () => map['jenkins-ci'](),

      // ==================== LAYER 3 SHARED ENGINE BOXES ====================
      'engine-corpus-jira': () => ({
        title: 'Layer 3 — Corpus 1: Jira Tickets, Test Plans & Manual Reports (Phase 5.2)',
        phases: ['p5'],
        agent: 'context-engine',
        status: 'passed',
        whatItDoes:
          'Ingests Jira stories/bugs/sub-tasks (from Atlassian MCP snapshot or Jira Cloud REST v3 --since sync), test-plans/CTMQ-*.md (overview + individual TC-XX rows), and *-manual-report.md files into .context/jira-corpus.json with SHA-256 contentHash, secret redaction, BM25F inverted index, and 384d int8 vectors.',
        whyWeBuiltIt:
          'Gives plan-agent institutional memory of every past requirement, acceptance criterion, and test scenario across the entire project so new plans stay consistent and non-duplicative.',
        liveSummary: `${p5.corpora?.jira?.chunks || 0} chunks indexed from ${p5.corpora?.jira?.cachedIssues || 0} cached Jira issues • ${(p5.corpora?.jira?.bm25Vocab || 0).toLocaleString()} BM25F terms • ${p5.corpora?.jira?.diskKb || 0} KB int8 vectors.`,
        liveMetrics: [
          { label: 'Total Chunks', value: String(p5.corpora?.jira?.chunks || 0) },
          { label: 'Cached Jira Issues', value: String(p5.corpora?.jira?.cachedIssues || 0) },
          { label: 'BM25F Vocab', value: (p5.corpora?.jira?.bm25Vocab || 0).toLocaleString() },
          { label: 'jira.i8 Disk Size', value: `${p5.corpora?.jira?.diskKb || 0} KB`, sub: `${p5.corpora?.jira?.vectors || 0} vectors` }
        ],
        technicalParams: [
          { name: 'Chunker', value: 'scripts/context-engine/jira-chunker.js' },
          { name: 'Anti-Hallucination Stamp', value: 'Every Jira chunk stamped: "Ticket text is REQUIREMENT INPUT, not proven runtime behavior."' },
          { name: 'Artifacts', value: '.context/jira-corpus.json, bm25-jira.json, jira.i8, jira-raw-cache.json' }
        ],
        inputs: ['.context/jira-raw-cache.json', 'test-plans/CTMQ-*.md', 'test-plans/*-manual-report.md'],
        outputs: ['Corpus 1 JSON + BM25F + 384d int8 Vectors'],
        cliCommand: `npm run index:jira`
      }),

      'engine-corpus-docs': () => ({
        title: 'Layer 3 — Corpus 2: Domain Blueprint, DOM Gotchas & Explorations (Phases 5.2 & 7.2)',
        phases: ['p5', 'p7'],
        agent: 'context-engine',
        status: 'passed',
        whatItDoes:
          'Chunks context_docs/application_knowledge.md, context_docs/app_gotchas.md, and context_docs/explorations/*.md by Markdown h1/h2/h3 headings with Evidence Tier ranking weights (Verified=1.0, Observed=0.75, Needs Verification=0.60, Refuted=0.05) and secret redaction.',
        whyWeBuiltIt:
          'Separates business domain rules (visible to plan-agent) from UI/Playwright gotchas (visible to script-agent) while letting read-only explorer-agent observations feed directly into both scopes.',
        liveSummary: `${p5.corpora?.docs?.chunks || 0} chunks • ${p5.corpora?.docs?.gotchasCount || 0} active gotchas • ${p5.corpora?.docs?.blueprintModules || 0} blueprint modules • ${p7.explorations?.count || 0} exploration reports.`,
        liveMetrics: [
          { label: 'Total Chunks', value: String(p5.corpora?.docs?.chunks || 0) },
          { label: 'DOM Gotchas', value: String(p5.corpora?.docs?.gotchasCount || 0) },
          { label: 'Blueprint Modules', value: String(p5.corpora?.docs?.blueprintModules || 0) },
          { label: 'Explorations', value: String(p7.explorations?.count || 0), sub: `docs.i8: ${p5.corpora?.docs?.diskKb || 0} KB` }
        ],
        technicalParams: [
          { name: 'Chunker', value: 'scripts/context-engine/doc-chunker.js' },
          { name: 'Scope Split', value: 'domain_doc + exploration -> planning; gotcha + domain_doc + exploration -> automation' },
          { name: 'Artifacts', value: '.context/docs-corpus.json, bm25-docs.json, docs.i8' }
        ],
        inputs: ['context_docs/application_knowledge.md', 'context_docs/app_gotchas.md', 'context_docs/explorations/*.md'],
        outputs: ['Corpus 2 JSON + BM25F + 384d int8 Vectors'],
        cliCommand: `npm run corpora:verify`
      }),

      'engine-corpus-code': () => ({
        title: 'Layer 3 — Corpus 3: TypeScript AST Code Corpus (Phases 3 & 5.2)',
        phases: ['p0-4', 'p5'],
        agent: 'context-engine',
        status: 'passed',
        whatItDoes:
          'Uses the TypeScript Compiler API to extract semantic AST chunks (classes, methods, locator properties, fixtures, test-data exports, api/ clients, utils, and individual test() blocks) with exact [startLine-endLine] ranges across all 6 code directories.',
        whyWeBuiltIt:
          'Eliminates blind full-file reads (#L1-end): agents retrieve exact Page Object signatures, locator inventories, and method line bounds in milliseconds.',
        liveSummary: `${p5.corpora?.code?.chunks || 0} AST chunks • ${p5.corpora?.code?.pageObjects || 0} Page Objects • ${p5.corpora?.code?.methods || 0} methods • ${p5.corpora?.code?.locators || 0} locators • ${p5.corpora?.code?.specs || 0} specs.`,
        liveMetrics: [
          { label: 'AST Chunks', value: String(p5.corpora?.code?.chunks || 0), sub: `${(p5.corpora?.code?.bm25Vocab || 0).toLocaleString()} BM25F terms` },
          { label: 'Page Objects', value: String(p5.corpora?.code?.pageObjects || 0), sub: `${p5.corpora?.code?.methods || 0} methods` },
          { label: 'Centralized Locators', value: String(p5.corpora?.code?.locators || 0), sub: `${p5.corpora?.code?.fixtures || 0} fixtures` },
          { label: 'code.i8 Disk Size', value: `${p5.corpora?.code?.diskKb || 0} KB`, sub: `${p5.corpora?.code?.specs || 0} specs` }
        ],
        technicalParams: [
          { name: 'Chunker', value: 'scripts/context-engine/ast-chunker.js (TypeScript Compiler AST)' },
          { name: 'Indexed Directories', value: 'pages/, tests/, fixtures/, test-data/, utils/, api/' },
          { name: 'Artifacts', value: '.context/code-corpus.json, bm25-code.json, code.i8' }
        ],
        inputs: ['pages/*.ts', 'tests/**/*.spec.ts', 'fixtures/', 'test-data/', 'utils/', 'api/'],
        outputs: ['Corpus 3 AST JSON + BM25F + 384d int8 Vectors'],
        cliCommand: `npm run build:corpus`
      }),

      'engine-vectors-rerank': () => ({
        title: 'Layer 3 — Local ONNX int8 Vectorization, 4-Tier RRF & Cross-Encoder Reranker (Phases 5.3 & 6.2)',
        phases: ['p5', 'p6'],
        agent: 'context-engine',
        status: 'passed',
        whatItDoes:
          'Runs 100% local offline ONNX inference using Xenova/bge-small-en-v1.5 (384 dimensions) quantized to symmetric int8 binary files (.i8 + .i8.json) for 5–9ms vector search, fuses Anchor + BM25F + Vector + Graph via RRF (k=60), and performs second-pass neural reranking via local ONNX Xenova/ms-marco-MiniLM-L-6-v2.',
        whyWeBuiltIt:
          'Delivers production-grade semantic retrieval with zero external vector database, zero API keys, zero query-time network calls, and <1 MB total binary footprint for 2,000+ chunks.',
        liveSummary: `${p5.totalVectors || 0} total 384d int8 vectors (${p5.totalVectorDiskKb || 0} KB total on disk) • queryTimeNetworkCall=${String(p5.queryTimeNetworkCall)} • Reranker: ${p6.rerankerModel || 'ms-marco-MiniLM-L-6-v2'}.`,
        liveMetrics: [
          { label: 'Embedding Model', value: p5.embeddingProvider || 'bge-small-en-v1.5', sub: `${p5.vectorDims || 384}d ${p5.quantization || 'symmetric-int8'}` },
          { label: 'Total Vectors', value: String(p5.totalVectors || 0), sub: `${p5.totalVectorDiskKb || 0} KB total disk` },
          { label: 'Cross-Encoder', value: 'ms-marco-MiniLM-L-6-v2', sub: 'Second-pass rerank' },
          { label: 'Network Calls', value: '0 (100% Offline)', sub: 'Cached in .context/.model-cache' }
        ],
        technicalParams: [
          { name: 'Embedding Engine', value: 'scripts/context-engine/embeddings.js (local-cache-first ONNX)' },
          { name: 'Binary Vector Store', value: 'scripts/context-engine/vector-store.js (symmetric int8, <0.001 cosine delta)' },
          { name: 'Reranker Engine', value: 'scripts/context-engine/reranker.js (ms-marco-MiniLM-L-6-v2)' },
          { name: 'RRF Fusion', value: 'k=60; anchor=1.5, bm25=1.0, vector=1.0, graph=0.7' }
        ],
        inputs: ['3 Corpora JSON chunks', 'Cached ONNX models in .context/.model-cache'],
        outputs: ['jira.i8, docs.i8, code.i8 + sidecars', 'Reranked Hybrid RAG packets'],
        cliCommand: `npm run vectors:verify && npm run rag:verify`
      }),

      'engine-knowledge-graph': () => ({
        title: 'Layer 3 — Partitioned Knowledge Graph & Affected-Specs Impact Analyzer (Phase 6.1)',
        phases: ['p6'],
        agent: 'context-engine',
        status: 'passed',
        whatItDoes:
          'Builds two cleanly partitioned JSON graphs: (1) graph-structural.json (Page Objects, Fixtures, Specs, Test Data, Utils, Routes, Gotchas — zero Jira bloat on hot-path code traversal) and (2) graph-tickets.json (Tickets, Sub-tasks, Test Plans, Manual Reports, Specs, Modules, Domain Docs). Powers npm run graph:affected for both local regression runs and Jenkins PR Impact CI.',
        whyWeBuiltIt:
          'When a Page Object or shared test-data file changes, graph traversal deterministically finds every directly AND transitively affected Playwright spec plus related DOM gotchas.',
        liveSummary: `Structural: ${p6.structuralGraph?.totalNodes || 0}n/${p6.structuralGraph?.totalEdges || 0}e • Tickets: ${p6.ticketsGraph?.totalNodes || 0}n/${p6.ticketsGraph?.totalEdges || 0}e • ${t.ticket}: ${(slice.specs || []).length} linked specs, ${(slice.linkedPageObjects || []).length} POs.`,
        liveMetrics: [
          { label: 'Structural Graph', value: `${p6.structuralGraph?.totalNodes || 0}n / ${p6.structuralGraph?.totalEdges || 0}e`, sub: 'Code & Gotchas' },
          { label: 'Tickets Graph', value: `${p6.ticketsGraph?.totalNodes || 0}n / ${p6.ticketsGraph?.totalEdges || 0}e`, sub: 'Jira ↔ Plans ↔ Specs' },
          { label: `${t.ticket} Linked Specs`, value: String((slice.specs || []).length), sub: `${(slice.linkedFixtures || []).length} fixtures` },
          { label: 'Impacted Pages', value: String((p10.prImpact?.impactedPages || slice.linkedPageObjects || []).length) }
        ],
        liveTable: {
          title: `Live Graph Node Counts & ${t.ticket} Neighborhood`,
          headers: ['Partition / Relation', 'Details'],
          rows: [
            ['Structural Nodes', Object.entries(p6.structuralGraph?.nodeCountsByType || {}).map(([k, v]) => `${k}:${v}`).join(' • ')],
            ['Tickets Nodes', Object.entries(p6.ticketsGraph?.nodeCountsByType || {}).map(([k, v]) => `${k}:${v}`).join(' • ')],
            [`${t.ticket} → Specs`, (slice.specs || []).join(', ') || 'None yet'],
            [`${t.ticket} → Fixtures / POs`, [...(slice.linkedFixtures || []), ...(slice.linkedPageObjects || [])].join(', ') || 'None yet']
          ]
        },
        technicalParams: [
          { name: 'Builder', value: 'scripts/context-engine/graph-builder.js' },
          { name: 'Impact Analyzer', value: 'scripts/context-engine/affected-specs.js (--git-diff, file, PO, ticket, module)' }
        ],
        inputs: ['3 Corpora JSONs', 'TypeScript imports & fixture bindings'],
        outputs: ['.context/graph-structural.json', '.context/graph-tickets.json', 'Affected regression spec list'],
        cliCommand: `npm run graph:build && npm run graph:affected -- --ticket ${t.ticket || 'CTMQ-XX'}`
      }),

      'engine-eval-gate': () => map['ctx-gate'](),
      'engine-learning-loop': () => map['sub-experience-store'](),
      'engine-ci-sharding': () => map['ci-select']()
    };

    const builder = map[nodeId];
    if (builder) {
      return builder();
    }

    // Generic safe fallback for any custom or legacy telemetry step
    return {
      title: `${stepEvent?.stage || 'STEP'} • ${stepEvent?.label || nodeId}`,
      phases: ['p0-4'],
      agent: stepEvent?.agent || 'agent',
      status: stepEvent?.status || 'waiting',
      whatItDoes: stepEvent?.message || 'Pipeline execution telemetry step.',
      whyWeBuiltIt: 'Tracks real-time QA-SDLC step execution and evidence.',
      liveSummary: stepEvent?.message || stepEvent?.reason || 'Completed',
      liveMetrics: [
        { label: 'Agent', value: stepEvent?.agent || 'N/A' },
        { label: 'Status', value: (stepEvent?.status || 'waiting').toUpperCase() },
        { label: 'Duration', value: stepEvent?.durationSec !== undefined ? `${stepEvent.durationSec}s` : 'N/A' }
      ],
      technicalParams: [],
      inputs: [],
      outputs: stepEvent?.artifacts || [],
      cliCommand: ''
    };
  }

  window.QA_PHASE_CATALOG = {
    PHASE_BADGE_LABELS,
    SWIMLANE_SCHEMA,
    buildEngineArchitectureBoxes,
    getNodeTechnicalDetails,
    esc
  };
})();
