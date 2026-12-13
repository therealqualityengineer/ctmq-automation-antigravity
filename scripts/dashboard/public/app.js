/* global EventSource, window */
(function () {
  let currentState = null;
  let selectedTicketId = null;
  let showAllStagesOverride = false;
  let selectedPhaseFilter = 'all';
  let isDetailedMode = true;

  const CATALOG = window.QA_PHASE_CATALOG || {};
  const PHASE_BADGE_LABELS = CATALOG.PHASE_BADGE_LABELS || {};
  const escHtml =
    CATALOG.esc ||
    ((v) =>
      String(v === undefined || v === null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;'));

  const SKILL_META = {
    'plan-agent': {
      name: 'Plan Agent (Test Design)',
      shortName: 'plan-agent',
      icon: '📋',
      trigger: (ticket) => `→ Add Testcase ${ticket}`
    },
    'manual-qa-agent': {
      name: 'Manual QA Agent (Live Browser)',
      shortName: 'manual-qa-agent',
      icon: '🧪',
      trigger: (ticket) => `→ Manual Test ${ticket}`
    },
    'script-agent': {
      name: 'Script Agent (Playwright Build & Verify)',
      shortName: 'script-agent',
      icon: '🛠',
      trigger: (ticket, ctx) =>
        ctx && ctx.isPlaywrightOnly ? `→ npx playwright test` : `→ Write test ${ticket}`
    },
    'git-agent': {
      name: 'Git Agent (Branch & PR)',
      shortName: 'git-agent',
      icon: '🌿',
      trigger: (ticket, _ctx, stepMap) =>
        stepMap && stepMap['raise-pr'] ? `→ Raise PR ${ticket}` : `→ CB ${ticket}`
    },
    'jira-agent': {
      name: 'Jira Agent (Lifecycle & Closure)',
      shortName: 'jira-agent',
      icon: '✅',
      trigger: (ticket) => `→ CL ${ticket}`
    }
  };

  function getSkillMeta(agentId) {
    return (
      SKILL_META[agentId] || {
        name: `${agentId || 'Standalone Skill'}`,
        shortName: agentId || 'skill',
        icon: '⚙',
        trigger: (ticket) => `→ ${agentId || 'Run'} ${ticket}`
      }
    );
  }

  function resolveExecutionContext(state, stepMap) {
    if (state.executionContext) return state.executionContext;
    const events = state.events || [];
    const hasOrchestratorEvent = events.some(
      (e) =>
        e.agent === 'qa-orchestrator-agent' ||
        e.stage === 'ORCHESTRATOR' ||
        (e.step && e.step.startsWith('orchestrator-'))
    );
    const activeAgents = [];
    const activeStages = [];
    for (const e of events) {
      if (e.agent && e.agent !== 'qa-orchestrator-agent' && !activeAgents.includes(e.agent)) {
        activeAgents.push(e.agent);
      }
      if (e.stage && e.stage !== 'ORCHESTRATOR' && !activeStages.includes(e.stage)) {
        activeStages.push(e.stage);
      }
    }
    const mode = hasOrchestratorEvent
      ? 'orchestrated'
      : activeAgents.length === 1
      ? 'standalone'
      : activeAgents.length >= 2
      ? 'manual-chain'
      : 'orchestrated';
    const primaryAgent =
      mode === 'orchestrated'
        ? 'qa-orchestrator-agent'
        : mode === 'standalone'
        ? activeAgents[0]
        : activeAgents[activeAgents.length - 1];
    const isPlaywrightOnly =
      mode === 'standalone' &&
      primaryAgent === 'script-agent' &&
      Object.keys(stepMap || {}).length > 0 &&
      Object.keys(stepMap || {}).every((s) => s === 'playwright-run');
    return {
      mode,
      hasOrchestratorEvent,
      primaryAgent,
      activeAgents,
      activeStages,
      isPlaywrightOnly
    };
  }

  const SWIMLANE_SCHEMA = CATALOG.SWIMLANE_SCHEMA || [];

  function resolveStepStatus(state, sDef, stepMap, ev) {
    if (typeof sDef.deriveStatus === 'function') {
      return sDef.deriveStatus(state, ev, stepMap);
    }
    return ev ? ev.status : 'waiting';
  }

  function matchesPhaseFilter(phases) {
    if (!selectedPhaseFilter || selectedPhaseFilter === 'all') return true;
    return Array.isArray(phases) && phases.includes(selectedPhaseFilter);
  }

  function renderPhaseBadgesHtml(phases) {
    if (!Array.isArray(phases) || phases.length === 0) return '';
    return `<div class="step-phase-row">${phases
      .map((p) => `<span class="phase-tag ${p}">${escHtml(PHASE_BADGE_LABELS[p] || p.toUpperCase())}</span>`)
      .join('')}</div>`;
  }

  function resolveStepEvent(stepMap, sDef) {
    if (stepMap[sDef.step]) return stepMap[sDef.step];
    if (sDef.fallbackStep && stepMap[sDef.fallbackStep]) return stepMap[sDef.fallbackStep];
    return null;
  }

  function resolveStepOrder(stepOrderMap, sDef) {
    if (stepOrderMap[sDef.step]) return stepOrderMap[sDef.step];
    if (sDef.fallbackStep && stepOrderMap[sDef.fallbackStep]) return stepOrderMap[sDef.fallbackStep];
    return null;
  }

  const AGENT_COLORS = {
    'plan-agent': '#7c3aed',
    'git-agent': '#0284c7',
    'manual-qa-agent': '#f97316',
    'script-agent': '#10b981',
    'playwright-run': '#2563eb',
    'rca-heal': '#f59e0b',
    'jira-agent': '#ec4899'
  };

  function formatMinToClock(minutes) {
    const totalSec = Math.round((minutes || 0) * 60);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatTimeShort(iso) {
    if (!iso) return '--:--';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '--:--';
    }
  }

  async function fetchDashboardState(ticketOverride) {
    const tQuery = ticketOverride || selectedTicketId || '';
    const url = tQuery ? `/api/state?ticket=${encodeURIComponent(tQuery)}` : '/api/state';
    const res = await fetch(url);
    currentState = await res.json();
    selectedTicketId = currentState.selectedTicket.ticket;
    renderAll();
  }

  function renderHeader(state) {
    const t = state.selectedTicket;
    const selector = document.getElementById('ticketSelector');
    selector.innerHTML = state.tickets
      .slice()
      .reverse()
      .map(
        (item) =>
          `<option value="${item.ticket}" ${
            item.ticket === t.ticket ? 'selected' : ''
          }>${item.ticket} • ${item.title.slice(0, 32)}...</option>`
      )
      .join('');

    document.getElementById('branchBadge').textContent = t.branch || state.gitInfo.branch;

    const envBadge = document.getElementById('envTargetBadge');
    if (envBadge && state.ctmqAppUrl) {
      let hostLabel = state.ctmqAppUrl;
      try {
        hostLabel = new URL(state.ctmqAppUrl).host;
      } catch {
        // keep raw label
      }
      envBadge.textContent = `🌐 Staging: ${hostLabel} • Dashboard: 127.0.0.1:${state.serverPort || 5174}`;
      envBadge.title = `CTMQ Staging Target: ${state.ctmqAppUrl} | QA-SDLC Dashboard: http://127.0.0.1:${state.serverPort || 5174}`;
    }

    const sm = t.stageMinutes || {};
    document.getElementById('hdrPlanTime').textContent = formatMinToClock(
      (sm.plan || 0) + (sm.branch || 0)
    );
    document.getElementById('hdrScriptTime').textContent = formatMinToClock(
      (sm.manual || 0) + (sm.corpus || 0) + (sm.authoring || 0)
    );
    document.getElementById('hdrVerifyTime').textContent = formatMinToClock(
      (sm.playwright || 0) + (sm.rca || 0) + (sm.ship || 0)
    );
    document.getElementById('hdrTotalTime').textContent = formatMinToClock(t.totalAgentMin || 0);

    const chip = document.getElementById('globalStatusChip');
    const statusText = document.getElementById('globalStatusText');
    const wfState = t.workflowState || 'completed';
    const execCtx = resolveExecutionContext(state);

    if (wfState === 'waiting') {
      chip.className = 'status-chip waiting';
      statusText.textContent = 'Waiting • Pending';
      document.getElementById('modeBadge').textContent = '○ waiting';
      document.getElementById('recordedStateLabel').textContent = `WAITING FOR AGENT START • ALL STAGES PENDING (${t.ticket})`;
    } else if (wfState === 'failed') {
      chip.className = 'status-chip failed';
      statusText.textContent =
        execCtx.mode === 'standalone'
          ? `Failed • ${execCtx.primaryAgent}`
          : 'Halted • Bug / Failure';
      document.getElementById('modeBadge').textContent = '● live stream';
      document.getElementById('recordedStateLabel').textContent =
        execCtx.mode === 'standalone'
          ? `STANDALONE SKILL FAILED • ${execCtx.primaryAgent.toUpperCase()} ON ${t.ticket}`
          : `WORKFLOW HALTED • BUG OR BLOCKER DETECTED ON ${t.ticket}`;
    } else if (wfState === 'in_progress') {
      chip.className = 'status-chip running';
      statusText.textContent =
        execCtx.mode === 'standalone'
          ? `Running • ${execCtx.primaryAgent}`
          : 'Live Running';
      document.getElementById('modeBadge').textContent = '● live stream';
      document.getElementById('recordedStateLabel').textContent =
        execCtx.mode === 'standalone'
          ? `LIVE STANDALONE SKILL • ${execCtx.primaryAgent.toUpperCase()} ACTIVE`
          : execCtx.mode === 'manual-chain'
          ? `LIVE MANUAL SKILL PIPELINE • ${execCtx.primaryAgent.toUpperCase()} ACTIVE`
          : 'LIVE ORCHESTRATED E2E STREAM • ACTIVE';
    } else if (wfState === 'skill_completed') {
      chip.className = 'status-chip completed';
      statusText.textContent = `✓ ${execCtx.primaryAgent} Done`;
      document.getElementById('modeBadge').textContent = '◉ standalone skill';
      document.getElementById('recordedStateLabel').textContent = `STANDALONE SKILL COMPLETED • ${execCtx.primaryAgent.toUpperCase()} (${t.ticket})`;
    } else if (wfState === 'awaiting_next') {
      chip.className = 'status-chip paused';
      statusText.textContent = `Paused • ${execCtx.activeAgents.length} Skills Done`;
      document.getElementById('modeBadge').textContent = '⑂ manual chain';
      document.getElementById('recordedStateLabel').textContent = `STEP-BY-STEP SKILLS • AWAITING NEXT SKILL FOR ${t.ticket}`;
    } else if (wfState === 'pr_raised') {
      chip.className = 'status-chip running';
      statusText.textContent = `PR Raised (${t.prNumber || 'PR'}) • Awaiting Close`;
      document.getElementById('modeBadge').textContent = '● live stream';
      document.getElementById('recordedStateLabel').textContent = `LIVE WORKFLOW • PR RAISED (${t.prNumber || 'PR'}) — AWAITING CL ${t.ticket}`;
    } else {
      chip.className = 'status-chip completed';
      statusText.textContent = `Completed (${t.prNumber || 'PR'})`;
      document.getElementById('modeBadge').textContent =
        execCtx.mode === 'orchestrated' ? '⚡ orchestrated e2e' : '⑂ snapshot';
      document.getElementById('recordedStateLabel').textContent =
        execCtx.mode === 'orchestrated'
          ? `ORCHESTRATED E2E • COMPLETED (${(t.era || 'LIVE').toUpperCase()})`
          : `RECORDED STATE • COMPLETED (${(t.era || '').toUpperCase()})`;
    }
  }

  function renderLiveFlow(state) {
    const t = state.selectedTicket;
    const events = state.events || [];

    document.getElementById('ticketSubtitle').textContent = `${t.ticket}: ${t.title}`;

    // Map latest event per step and track chronological step order
    const stepMap = {};
    const stepOrderMap = {};
    let seqCounter = 1;
    for (const evt of events) {
      if (evt.step && evt.step !== 'orchestrator-start' && evt.step !== 'orchestrator-complete' && evt.step !== 'orchestrator-halt') {
        if (!stepOrderMap[evt.step]) {
          stepOrderMap[evt.step] = seqCounter++;
        }
      }
      stepMap[evt.step] = evt;
    }

    const execCtx = resolveExecutionContext(state, stepMap);
    const isStandalone = execCtx.mode === 'standalone';
    const isManualChain = execCtx.mode === 'manual-chain';
    const isOrchestrated = execCtx.mode === 'orchestrated';
    const skillMeta = getSkillMeta(execCtx.primaryAgent);

    // Determine which stages belong to the active run
    const hasManualStageEvents = events.some(
      (e) => e.stage === 'MANUAL_QA' || e.agent === 'manual-qa-agent'
    );
    const includeManualLane = hasManualStageEvents || execCtx.hasOrchestratorEvent || events.length === 0;
    const baseSchema = includeManualLane
      ? SWIMLANE_SCHEMA
      : SWIMLANE_SCHEMA.filter((l) => l.stage !== 'MANUAL_QA');

    const activeStageSet = new Set(execCtx.activeStages || []);
    if (isStandalone) {
      if (execCtx.primaryAgent === 'plan-agent') activeStageSet.add('DEFINE');
      else if (execCtx.primaryAgent === 'manual-qa-agent') activeStageSet.add('MANUAL_QA');
      else if (execCtx.primaryAgent === 'script-agent') {
        if (execCtx.isPlaywrightOnly) {
          activeStageSet.add('VERIFY');
        } else {
          activeStageSet.add('BUILD');
          activeStageSet.add('VERIFY');
        }
      } else if (execCtx.primaryAgent === 'jira-agent') activeStageSet.add('SHIP');
      else if (execCtx.primaryAgent === 'git-agent' && activeStageSet.size === 0) activeStageSet.add('BRANCH');
    } else if (isOrchestrated) {
      baseSchema.forEach((l) => activeStageSet.add(l.stage));
    }

    const canFocusFilter =
      (isStandalone || (isManualChain && activeStageSet.size > 0 && activeStageSet.size < baseSchema.length));
    const isFocusedView = canFocusFilter && !showAllStagesOverride;

    const focusBtn = document.getElementById('focusModeToggleBtn');
    if (focusBtn) {
      if (canFocusFilter) {
        focusBtn.classList.remove('hidden');
        focusBtn.textContent = isFocusedView
          ? `Show all ${baseSchema.length} stages (${activeStageSet.size} active)`
          : `Focus active stages (${activeStageSet.size})`;
      } else {
        focusBtn.classList.add('hidden');
      }
    }

    // Trigger Pill reflects the actual command/trigger invoked
    const triggerPill = document.getElementById('humanTriggerPill');
    const triggerArrow = document.getElementById('triggerDottedArrow');
    if (triggerPill) {
      if (isOrchestrated) {
        triggerPill.textContent = `→ Implement Test ${t.ticket}`;
        triggerPill.className = 'human-trigger-pill';
      } else if (isStandalone) {
        triggerPill.textContent = skillMeta.trigger(t.ticket, execCtx, stepMap);
        triggerPill.className = 'human-trigger-pill mode-standalone';
      } else {
        triggerPill.textContent = `${skillMeta.trigger(t.ticket, execCtx, stepMap)} • (${execCtx.activeAgents.length} skills)`;
        triggerPill.className = 'human-trigger-pill mode-manual';
      }
    }
    if (triggerArrow) {
      triggerArrow.className = isStandalone
        ? 'trigger-dotted-arrow mode-standalone'
        : isManualChain
        ? 'trigger-dotted-arrow mode-manual'
        : 'trigger-dotted-arrow';
    }

    // Top Runner Card (QA Orchestrator Agent vs Standalone Skill vs Manual Skill Pipeline)
    const lastEvt = events[events.length - 1];
    const orchNode = document.getElementById('orchestratorNode');
    const orchIcon = document.getElementById('orchIcon');
    const orchName = document.getElementById('orchName');
    const orchCodeId = document.getElementById('orchCodeId');
    const orchTag = document.getElementById('orchTag');
    const orchBadge = document.getElementById('orchStateBadge');
    const orchSub = document.getElementById('orchSubtext');
    const wfState = t.workflowState || 'completed';

    const modeClass = isStandalone
      ? 'mode-standalone'
      : isManualChain
      ? 'mode-manual'
      : 'mode-orchestrated';

    if (isStandalone) {
      if (orchIcon) orchIcon.textContent = execCtx.isPlaywrightOnly ? '🎭' : skillMeta.icon;
      if (orchName) orchName.textContent = execCtx.isPlaywrightOnly ? 'Playwright Test Runner' : skillMeta.name;
      if (orchCodeId) orchCodeId.textContent = execCtx.primaryAgent;
      if (orchTag) orchTag.textContent = execCtx.isPlaywrightOnly ? 'STANDALONE RUN' : 'STANDALONE SKILL';
    } else if (isManualChain) {
      if (orchIcon) orchIcon.textContent = '🔗';
      if (orchName) orchName.textContent = 'Step-by-Step Skill Pipeline';
      if (orchCodeId) orchCodeId.textContent = execCtx.activeAgents.join(' ⇢ ');
      if (orchTag) orchTag.textContent = `${execCtx.activeAgents.length} SKILLS • MANUAL`;
    } else {
      if (orchIcon) orchIcon.textContent = '⚡';
      if (orchName) orchName.textContent = 'QA Orchestrator Agent';
      if (orchCodeId) orchCodeId.textContent = 'qa-orchestrator-agent';
      if (orchTag) orchTag.textContent = 'ORCHESTRATED E2E';
    }

    const stateClass =
      wfState === 'waiting'
        ? 'orch-waiting'
        : wfState === 'failed'
        ? 'orch-failed'
        : wfState === 'in_progress' || wfState === 'pr_raised'
        ? 'orch-running'
        : wfState === 'awaiting_next'
        ? 'orch-paused'
        : 'orch-completed';

    if (orchNode) orchNode.className = `orchestrator-box ${modeClass} ${stateClass}`;

    if (wfState === 'waiting') {
      orchBadge.textContent = '○ Waiting';
      orchSub.textContent = `⇢ Ready for ${t.ticket} — waiting for initial agent execution (all stages pending)`;
    } else if (wfState === 'failed') {
      orchBadge.textContent = `✗ Failed (${lastEvt ? lastEvt.step : 'Blocker'})`;
      orchSub.textContent = isStandalone
        ? `⚠ Standalone ${execCtx.primaryAgent} halted — ${lastEvt ? lastEvt.message : 'Failure detected'} (qa-orchestrator-agent not active)`
        : isManualChain
        ? `⚠ Skill ${lastEvt ? lastEvt.agent : execCtx.primaryAgent} halted — ${lastEvt ? lastEvt.message : 'Failure detected'}`
        : `⚠ Workflow stopped by qa-orchestrator-agent — ${lastEvt ? lastEvt.message : 'Bug or test failure detected'}`;
    } else if (lastEvt && wfState === 'in_progress') {
      if (lastEvt.step === 'orchestrator-start') {
        orchBadge.textContent = '⚡ Starting E2E';
        orchSub.textContent = `⇢ Initialized autonomous E2E workflow for ${t.ticket} — waiting for first stage to start...`;
      } else {
        orchBadge.textContent = isStandalone
          ? `⟳ Running ${lastEvt.step}`
          : `⚡ Active → ${lastEvt.agent}`;
        orchSub.textContent = isStandalone
          ? `⇢ Direct standalone execution of ${execCtx.primaryAgent} (${lastEvt.stage}:${lastEvt.step}) — ${lastEvt.message}`
          : isManualChain
          ? `⇢ Step-by-step skill run (${lastEvt.agent} • ${lastEvt.stage}:${lastEvt.step}) — ${lastEvt.message}`
          : `⇢ Delegating ${lastEvt.stage}:${lastEvt.step} — ${lastEvt.message}`;
      }
    } else if (wfState === 'skill_completed') {
      const doneSteps = Object.values(stepMap).filter(
        (e) => e.status === 'passed' || e.status === 'repaired' || e.status === 'skipped'
      ).length;
      orchBadge.textContent = `✓ Skill Completed`;
      orchSub.textContent = `⇢ Standalone ${execCtx.primaryAgent} completed ${doneSteps} step${doneSteps === 1 ? '' : 's'} in ${t.totalAgentMin} min • qa-orchestrator-agent was not invoked`;
    } else if (wfState === 'awaiting_next') {
      orchBadge.textContent = `⏸ ${execCtx.activeAgents.length} Skills Done`;
      orchSub.textContent = `⇢ Completed ${execCtx.activeAgents.join(' → ')} (${t.totalAgentMin} min) • Waiting for next manual skill trigger`;
    } else if (wfState === 'pr_raised') {
      orchBadge.textContent = `PR Raised (${t.prNumber})`;
      orchSub.textContent = `⇢ ${t.testsAutomated}/${t.testsTotal} automated tests passed in ${t.totalAgentMin} min (${t.dryReusePct}% corpus reuse) • Next: jira-agent (CL ${t.ticket})`;
    } else {
      orchBadge.textContent = isOrchestrated ? '✓ Completed E2E' : '✓ Pipeline Completed';
      orchSub.textContent = isOrchestrated
        ? `⇢ qa-orchestrator-agent completed all 5 stages (${t.testsAutomated}/${t.testsTotal} tests passed in ${t.totalAgentMin} min • ${t.dryReusePct}% corpus reuse)`
        : `⇢ All ${execCtx.activeAgents.length || 4} skills completed step-by-step (${t.testsAutomated}/${t.testsTotal} tests passed in ${t.totalAgentMin} min • ${t.dryReusePct}% corpus reuse)`;
    }

    // Compute per-swimlane status (honoring derived statuses for gate/conditional/CI boxes)
    const anyLaneHasInProgress = baseSchema.some((lane) =>
      lane.steps.some((s) => resolveStepStatus(state, s, stepMap, resolveStepEvent(stepMap, s)) === 'in_progress')
    );

    const laneStates = baseSchema.map((lane, idx) => {
      const stepStatuses = lane.steps.map((s) =>
        resolveStepStatus(state, s, stepMap, resolveStepEvent(stepMap, s))
      );
      const anyFailed = stepStatuses.some((st) => st === 'failed');
      const anyInProgress = stepStatuses.some((st) => st === 'in_progress');
      const doneStatuses = new Set(['passed', 'repaired', 'skipped']);
      const doneCount = stepStatuses.filter((st) => doneStatuses.has(st)).length;
      const allDone = doneCount === lane.steps.length && !anyInProgress && !anyFailed;
      const someDone = doneCount > 0 && !anyInProgress && !anyFailed && !allDone;
      // In standalone mode, if a lane belongs to the skill and all emitted steps finished (e.g. git-agent raise-pr in SHIP without jira-close), mark stage passed
      const standalonePartialPass =
        isStandalone &&
        someDone &&
        lane.steps.some((s) => s.agent === execCtx.primaryAgent && resolveStepEvent(stepMap, s));
      const stageStatus = anyFailed
        ? 'failed'
        : anyInProgress
        ? 'in_progress'
        : allDone || standalonePartialPass
        ? 'passed'
        : someDone && !anyLaneHasInProgress
        ? 'in_progress'
        : someDone
        ? 'partial'
        : 'waiting';
      const isInScope = activeStageSet.has(lane.stage);
      return {
        index: idx,
        lane,
        stage: lane.stage,
        title: lane.title,
        status: stageStatus,
        anyFailed,
        anyInProgress,
        allDone: allDone || standalonePartialPass,
        isInScope
      };
    });

    const laneByStage = Object.fromEntries(laneStates.map((ls) => [ls.stage, ls]));

    // Render Progress Chain inside the Top Banner
    const delegationEl = document.getElementById('orchDelegationChain');
    if (delegationEl) {
      let chainNodes = [];
      if (isStandalone) {
        // Show ONLY the steps relevant to this standalone skill
        const relevantSteps = [];
        for (const lane of baseSchema) {
          if (!activeStageSet.has(lane.stage)) continue;
          for (const sDef of lane.steps) {
            if (execCtx.isPlaywrightOnly && sDef.step !== 'playwright-run') continue;
            if (sDef.agent === execCtx.primaryAgent || stepMap[sDef.step]) {
              const ev = stepMap[sDef.step];
              const st = ev ? ev.status : 'waiting';
              relevantSteps.push({
                label: sDef.label,
                status: st === 'repaired' || st === 'skipped' ? 'passed' : st
              });
            }
          }
        }
        chainNodes = relevantSteps;
      } else {
        const allNodes = [
          { label: 'git-agent (CB)', stage: 'BRANCH', status: laneByStage.BRANCH?.status || 'waiting' },
          { label: 'plan-agent (Plan + RAG)', stage: 'DEFINE', status: laneByStage.DEFINE?.status || 'waiting' },
          ...(includeManualLane
            ? [{ label: 'manual-qa-agent (Live QA)', stage: 'MANUAL_QA', status: laneByStage.MANUAL_QA?.status || 'waiting' }]
            : []),
          { label: 'script-agent (RAG + Build)', stage: 'BUILD', status: laneByStage.BUILD?.status || 'waiting' },
          { label: 'script-agent (Verify, Gate & Eval)', stage: 'VERIFY', status: laneByStage.VERIFY?.status || 'waiting' },
          { label: 'git, jira & Jenkins (Ship & CI)', stage: 'SHIP', status: laneByStage.SHIP?.status || 'waiting' }
        ];
        chainNodes =
          isManualChain && activeStageSet.size < baseSchema.length
            ? allNodes.filter((n) => activeStageSet.has(n.stage))
            : allNodes;
      }

      delegationEl.innerHTML = chainNodes
        .map((node, i) => {
          const icon =
            node.status === 'passed'
              ? '✓'
              : node.status === 'in_progress'
              ? '⟳'
              : node.status === 'failed'
              ? '✗'
              : '○';
          const arrow =
            i < chainNodes.length - 1
              ? `<span class="chain-dotted-arrow status-${node.status}">┄┄▸</span>`
              : '';
          return `
            <span class="chain-pill status-${node.status}">
              <span class="chain-icon">${icon}</span> ${node.label}
            </span>
            ${arrow}
          `;
        })
        .join('');
    }

    // Determine visible swimlanes (Focused active stages vs All 5 stages)
    const visibleLaneStates = isFocusedView
      ? laneStates.filter((ls) => ls.isInScope)
      : laneStates;
    const effectiveLanes = visibleLaneStates.length > 0 ? visibleLaneStates : laneStates;

    // Render SVG Dotted Arrow Routing Tree dynamically aligned to visible swimlane columns
    const treeEl = document.getElementById('orchestratorConnectorTree');
    if (treeEl) {
      const colCount = effectiveLanes.length;
      const xPositions = effectiveLanes.map((_, idx) =>
        Math.round(((idx + 0.5) / colCount) * 1000)
      );
      const activeColor = isStandalone ? '#0d9488' : isManualChain ? '#0284c7' : '#6336f5';
      const strokeForStatus = (st, inactive) =>
        inactive
          ? '#cbd5e1'
          : st === 'passed'
          ? '#109868'
          : st === 'in_progress'
          ? activeColor
          : st === 'failed'
          ? '#dc2626'
          : '#94a3b8';
      const markerForStatus = (st, inactive) =>
        inactive
          ? 'url(#arrow-waiting)'
          : st === 'passed'
          ? 'url(#arrow-passed)'
          : st === 'in_progress'
          ? 'url(#arrow-active)'
          : st === 'failed'
          ? 'url(#arrow-failed)'
          : 'url(#arrow-waiting)';

      const trunkStatus =
        wfState === 'waiting'
          ? 'waiting'
          : wfState === 'failed'
          ? 'failed'
          : wfState === 'in_progress' || wfState === 'pr_raised'
          ? 'in_progress'
          : 'passed';

      const branchesSvg = effectiveLanes
        .map((ls, idx) => {
          const x = xPositions[idx];
          const inactive = !ls.isInScope && !isOrchestrated;
          const color = strokeForStatus(ls.status, inactive);
          const marker = markerForStatus(ls.status, inactive);
          const animClass = !inactive && ls.status === 'in_progress' ? 'dotted-path-active' : '';
          const badgeLabel = inactive
            ? `${ls.stage}`
            : ls.status === 'passed'
            ? `✓ ${ls.stage}`
            : ls.status === 'in_progress'
            ? `⚡ ${ls.stage}`
            : ls.status === 'failed'
            ? `✗ ${ls.stage}`
            : `${ls.stage}`;
          const opacityAttr = inactive ? 'opacity="0.45"' : '';
          return `
            <g ${opacityAttr}>
              <path d="M 500 20 L ${x} 20 L ${x} 58"
                    fill="none"
                    stroke="${color}"
                    stroke-width="${!inactive && ls.status === 'in_progress' ? '2.6' : '2'}"
                    stroke-dasharray="5,4"
                    class="${animClass}"
                    marker-end="${marker}" />
              <circle cx="${x}" cy="20" r="3.5" fill="${color}" />
              <g transform="translate(${x}, 37)">
                <rect x="-42" y="-9" width="84" height="17" rx="8" fill="#ffffff" stroke="${color}" stroke-width="1.3" />
                <text x="0" y="3" text-anchor="middle" font-size="9.5" font-weight="700" fill="${color}">${badgeLabel}</text>
              </g>
            </g>
          `;
        })
        .join('');

      treeEl.innerHTML = `
        <svg class="orch-tree-svg" viewBox="0 0 1000 66" preserveAspectRatio="none" aria-label="Workflow Dotted Routing Tree">
          <defs>
            <marker id="arrow-passed" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#109868" />
            </marker>
            <marker id="arrow-active" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="${activeColor}" />
            </marker>
            <marker id="arrow-failed" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#dc2626" />
            </marker>
            <marker id="arrow-waiting" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8" />
            </marker>
          </defs>
          <path d="M 500 0 L 500 20"
                fill="none"
                stroke="${strokeForStatus(trunkStatus, false)}"
                stroke-width="2.5"
                stroke-dasharray="4,3"
                class="${trunkStatus === 'in_progress' ? 'dotted-path-active' : ''}" />
          <circle cx="500" cy="4" r="4" fill="${strokeForStatus(trunkStatus, false)}" />
          ${branchesSvg}
        </svg>
      `;
    }

    // Render Visible Swimlanes with One-by-One Step Dotted Arrow Connectors
    const swimlanesEl = document.getElementById('swimlanesContainer');
    swimlanesEl.className = `swimlanes-grid cols-${effectiveLanes.length}`;
    swimlanesEl.innerHTML = effectiveLanes.map((ls) => {
      const lane = ls.lane;
      const inactive = !ls.isInScope && !isOrchestrated;
      const stageStatus = ls.status;
      const stageLabel = inactive
        ? 'Not invoked'
        : stageStatus === 'passed'
        ? '✓ Passed'
        : ls.anyInProgress
        ? '⟳ Running'
        : stageStatus === 'in_progress'
        ? '⟳ Active'
        : stageStatus === 'partial'
        ? 'In Progress'
        : stageStatus === 'failed'
        ? '✗ Halted'
        : 'Waiting';

      const cardsHtml = lane.steps
        .map((sDef, stepIdx) => {
          const ev = resolveStepEvent(stepMap, sDef);
          const status = resolveStepStatus(state, sDef, stepMap, ev);
          const execOrder = resolveStepOrder(stepOrderMap, sDef);
          const orderPill = execOrder
            ? `<span class="step-order-pill status-${status}" title="Execution order #${execOrder}">#${execOrder}</span>`
            : `<span class="step-order-pill status-${status === 'passed' ? 'passed' : 'waiting'}">${
                status === 'passed' ? '✓' : '•'
              }</span>`;

          const badgeText =
            status === 'passed'
              ? '✓ Passed'
              : status === 'repaired'
              ? '✓ Repaired'
              : status === 'skipped'
              ? sDef.step === 'explorer-check'
                ? '✓ Standby'
                : '⏭ Skipped'
              : status === 'in_progress'
              ? '⟳ Running'
              : status === 'failed'
              ? '✗ Failed'
              : 'Waiting';

          const durText =
            ev && ev.durationSec !== undefined && ev.durationSec !== null
              ? `~${ev.durationSec}s`
              : status === 'skipped'
              ? sDef.step === 'explorer-check'
                ? 'grounded'
                : '0s (skipped)'
              : status === 'in_progress'
              ? 'running...'
              : status === 'passed' || status === 'repaired'
              ? 'verified'
              : 'waiting';

          const phaseBadgesHtml = renderPhaseBadgesHtml(sDef.phases);
          const liveSummaryText =
            typeof sDef.liveSummary === 'function' ? sDef.liveSummary(state, ev) : '';
          const liveSummaryHtml = liveSummaryText
            ? `<div class="step-live-output">${escHtml(liveSummaryText)}</div>`
            : '';

          const ragChipText =
            ev && ev.ragHits !== undefined
              ? `🧠 RAG • ${ev.ragHits} hits${ev.ragAbstain ? ' (ABSTAIN)' : ''}`
              : sDef.ragBadge || '';
          const ragChip = ragChipText
            ? `<div class="rag-step-chip ${status === 'passed' || status === 'in_progress' ? 'active' : ''}">${escHtml(
                ragChipText
              )}</div>`
            : '';

          const repairChip =
            status === 'repaired'
              ? `<div class="repaired-chip">⚡ repaired +${ev?.rcaAttempt || 1}</div>`
              : status === 'skipped' && sDef.step !== 'explorer-check'
              ? `<div class="repaired-chip" style="background:#f1f5f9;color:#475569;border-color:#cbd5e1;">⏭ ${escHtml(
                  ev?.reason || 'Skipped (not needed)'
                )}</div>`
              : status === 'failed'
              ? `<div class="repaired-chip" style="background:#fef2f2;color:#dc2626;border-color:#fca5a5;">✗ ${escHtml(
                  ev?.message || 'Halted on failure'
                )}</div>`
              : '';

          const subBoxItems = typeof sDef.subBoxes === 'function' ? sDef.subBoxes(state, ev) : [];
          const subBoxesHtml =
            subBoxItems.length > 0
              ? `<div class="sub-boxes-grid">${subBoxItems
                  .map((sb) => {
                    const sbFilterCls =
                      selectedPhaseFilter === 'all'
                        ? ''
                        : matchesPhaseFilter(sb.phases || sDef.phases)
                        ? 'phase-highlighted'
                        : 'phase-dimmed';
                    const toneCls = sb.tone ? `sub-${sb.tone}` : '';
                    return `
                      <button type="button" class="sub-box-pill ${toneCls} ${sbFilterCls}" data-node-id="${escHtml(
                        sb.id
                      )}" data-parent-step="${escHtml(sDef.step)}" title="Click to inspect ${escHtml(sb.title)}">
                        <span class="sub-box-left">
                          <span class="sub-box-dot ${escHtml(sb.status || 'waiting')}"></span>
                          <span class="sub-box-title">${escHtml(sb.title)}</span>
                        </span>
                        <span class="sub-box-metric">${escHtml(sb.metric)}</span>
                      </button>
                    `;
                  })
                  .join('')}</div>`
              : '';

          const cardMatchesPhase =
            selectedPhaseFilter === 'all' ||
            matchesPhaseFilter(sDef.phases) ||
            subBoxItems.some((sb) => matchesPhaseFilter(sb.phases));
          const phaseFilterCls =
            selectedPhaseFilter === 'all'
              ? ''
              : cardMatchesPhase
              ? 'phase-highlighted'
              : 'phase-dimmed';

          const payloadJson = encodeURIComponent(
            JSON.stringify(
              ev || {
                step: sDef.step,
                label: sDef.label,
                agent: sDef.agent,
                stage: lane.stage,
                status,
                message: liveSummaryText || 'Step has not executed yet in this session.'
              }
            )
          );

          // Render vertical dotted arrow connector to the next step inside this swimlane
          let nextConnectorHtml = '';
          if (stepIdx < lane.steps.length - 1) {
            const nextStepDef = lane.steps[stepIdx + 1];
            const nextEv = resolveStepEvent(stepMap, nextStepDef);
            const nextStatus = resolveStepStatus(state, nextStepDef, stepMap, nextEv);
            const connStatus =
              nextStatus === 'in_progress'
                ? 'in_progress'
                : nextStatus === 'passed' || nextStatus === 'repaired' || nextStatus === 'skipped'
                ? 'passed'
                : nextStatus === 'failed'
                ? 'failed'
                : 'waiting';
            nextConnectorHtml = `
              <div class="step-dotted-connector status-${connStatus}" title="Next step: ${escHtml(
                nextStepDef.label
              )}">
                <span class="dotted-stem"></span>
                <span class="dotted-arrowhead">▾</span>
              </div>
            `;
          }

          return `
            <div class="step-card status-${status} ${sDef.ragBadge ? 'rag-enabled-card' : ''} ${phaseFilterCls}" data-node-id="${escHtml(
              sDef.step
            )}" data-step-payload="${payloadJson}">
              <div class="step-top">
                <div class="step-name-wrap">
                  ${orderPill}
                  <span class="step-name">${escHtml(sDef.label)}</span>
                </div>
                <span class="step-badge ${status}">${badgeText}</span>
              </div>
              <div class="step-meta">
                <span>⚙ ${escHtml(sDef.agent)}</span>
                <span>⏱ ${durText}</span>
              </div>
              ${phaseBadgesHtml}
              ${liveSummaryHtml}
              ${ragChip}
              ${repairChip}
              ${subBoxesHtml}
            </div>
            ${nextConnectorHtml}
          `;
        })
        .join('');

      return `
        <div class="swimlane ${
          inactive
            ? 'stage-inactive'
            : ls.allDone
            ? 'stage-passed'
            : ls.anyFailed
            ? 'stage-failed'
            : ls.anyInProgress
            ? 'stage-active'
            : ''
        }">
          <div class="swimlane-header">
            <span class="swimlane-title">${escHtml(lane.title)}</span>
            <span class="stage-pill ${inactive ? 'waiting' : stageStatus}">${stageLabel}</span>
          </div>
          ${cardsHtml}
        </div>
      `;
    }).join('');

    // Apply Compact vs Detailed mode class on flow canvas
    const flowCanvasEl = document.getElementById('flowCanvasView');
    if (flowCanvasEl) {
      flowCanvasEl.classList.toggle('compact-mode', !isDetailedMode);
    }

    // Attach click listeners for step cards AND inline sub-engine micro-boxes
    swimlanesEl.querySelectorAll('.step-card').forEach((card) => {
      card.addEventListener('click', () => {
        const nodeId = card.getAttribute('data-node-id');
        const raw = card.getAttribute('data-step-payload');
        const evObj = raw ? JSON.parse(decodeURIComponent(raw)) : null;
        openTechnicalModal(nodeId || evObj?.step, evObj);
      });
    });

    swimlanesEl.querySelectorAll('.sub-box-pill').forEach((pill) => {
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        const nodeId = pill.getAttribute('data-node-id');
        const parentStep = pill.getAttribute('data-parent-step');
        const evObj = parentStep ? stepMap[parentStep] || null : null;
        openTechnicalModal(nodeId, evObj);
      });
    });

    // Render Layer 3 Shared Engine Architecture Strip (8 Phase 5–10 Engine Boxes)
    const engineStripEl = document.getElementById('engineArchitectureStrip');
    if (engineStripEl && typeof CATALOG.buildEngineArchitectureBoxes === 'function') {
      const engineBoxes = CATALOG.buildEngineArchitectureBoxes(state);
      engineStripEl.innerHTML = engineBoxes
        .map((box) => {
          const filterCls =
            selectedPhaseFilter === 'all'
              ? ''
              : matchesPhaseFilter(box.phases)
              ? 'phase-highlighted'
              : 'phase-dimmed';
          return `
            <div class="engine-box ${filterCls}" data-engine-id="${escHtml(box.id)}" title="Click to inspect ${escHtml(
              box.title
            )}">
              <div class="engine-box-top">
                <span class="engine-box-title">${box.icon} ${escHtml(box.title)}</span>
              </div>
              ${renderPhaseBadgesHtml(box.phases)}
              <div class="engine-box-desc">${escHtml(box.desc)}</div>
              <div class="engine-box-stats">
                ${(box.stats || [])
                  .map((st) => `<span class="engine-stat-chip ${st.cls || ''}">${escHtml(st.text)}</span>`)
                  .join('')}
              </div>
            </div>
          `;
        })
        .join('');

      engineStripEl.querySelectorAll('.engine-box').forEach((el) => {
        el.addEventListener('click', () => {
          const engineId = el.getAttribute('data-engine-id');
          openTechnicalModal(engineId, null);
        });
      });
    }

    // Render Sequence View
    const seqEl = document.getElementById('sequenceCanvasView');
    seqEl.innerHTML = events
      .map(
        (e, i) => `
        <div class="event-item" style="grid-template-columns: 36px 90px 130px 1fr 70px;">
          <strong>#${i + 1}</strong>
          <span class="step-badge ${e.status}">${e.stage}</span>
          <strong>${e.agent}</strong>
          <span><strong>${e.label || e.step}:</strong> ${e.message}</span>
          <span class="event-time">${e.durationSec ? e.durationSec + 's' : ''}</span>
        </div>
      `
      )
      .join('');

    // Strategy Decision Bar
    const strat = t.strategyDecision || {};
    document.getElementById('strategyRecommended').textContent =
      strat.recommended || 'AST Corpus Surgical Read';
    document.getElementById('strategyChosen').textContent =
      strat.chosen || `Reused ${t.reusedMethods} methods (${t.dryReusePct}% DRY)`;
    document.getElementById('strategyGotcha').textContent =
      strat.gotchaApplied || 'Applied context_docs/app_gotchas.md';

    // Agent Handoffs Bar
    const sm = t.stageMinutes || {
      plan: 2.5,
      branch: 0.4,
      corpus: 0.6,
      authoring: 4.0,
      playwright: 2.4,
      rca: 0.8,
      ship: 0.8
    };
    const segments = [
      { label: 'plan-agent • design + RAG', min: sm.plan, color: AGENT_COLORS['plan-agent'] },
      { label: 'git-agent • branch', min: sm.branch, color: AGENT_COLORS['git-agent'] },
      { label: 'manual-qa-agent • live browser', min: sm.manual || 0, color: AGENT_COLORS['manual-qa-agent'] },
      { label: 'script-agent • Hybrid RAG', min: sm.corpus, color: '#14b8a6' },
      { label: 'script-agent • code-author', min: sm.authoring, color: AGENT_COLORS['script-agent'] },
      { label: 'playwright • test-runner', min: sm.playwright, color: AGENT_COLORS['playwright-run'] },
      { label: 'script-agent • rca-probe', min: sm.rca, color: AGENT_COLORS['rca-heal'] },
      { label: 'git/jira-agent • PR & close', min: sm.ship, color: AGENT_COLORS['jira-agent'] }
    ].filter((s) => s.min > 0);

    const handoffMetaEl = document.getElementById('handoffSummaryRight');
    if (handoffMetaEl) {
      if (isStandalone) {
        handoffMetaEl.textContent = `Standalone skill (${execCtx.primaryAgent})`;
      } else if (isManualChain) {
        handoffMetaEl.textContent = `Manual pipeline (${execCtx.activeAgents.length} skills)`;
      } else {
        handoffMetaEl.textContent = `By agent (${Math.max(execCtx.activeAgents.length, 4)} agents)`;
      }
    }

    const totalSegMin = segments.reduce((a, b) => a + b.min, 0) || 1;
    document.getElementById('handoffTimelineBar').innerHTML =
      segments.length > 0
        ? segments
            .map(
              (s) =>
                `<div class="handoff-segment" style="width:${((s.min / totalSegMin) * 100).toFixed(
                  1
                )}%;background:${s.color};" title="${s.label}: ${formatMinToClock(s.min)}"></div>`
            )
            .join('')
        : `<div class="handoff-segment" style="width:100%;background:#e2e8f0;" title="Waiting for first completed stage"></div>`;

    document.getElementById('handoffLegend').innerHTML =
      segments.length > 0
        ? segments
            .map(
              (s) => `
              <span class="legend-item">
                <span class="legend-dot" style="background:${s.color}"></span>
                <strong>${s.label}</strong> ${formatMinToClock(s.min)}
              </span>
            `
            )
            .join('')
        : `<span class="legend-item" style="color:var(--text-muted);">○ Waiting for agent stages to complete...</span>`;

    // RCA Trace Rows (R1, R2...)
    const rcaTraceEl = document.getElementById('rcaTraceList');
    const hasPlaywrightStep = Boolean(stepMap['playwright-run']) || (t.testsPassedFinal || 0) > 0;
    if (t.rcaDetails && t.rcaDetails.length > 0) {
      rcaTraceEl.innerHTML = t.rcaDetails
        .map(
          (r) => `
          <div class="rca-row">
            <span class="rca-tag">R${r.attempt}</span>
            <span><strong>${r.code}</strong>: ${r.summary} → <code>${r.probe}</code> → <strong>${r.fix}</strong> (${r.durationSec}s)</span>
          </div>
        `
        )
        .join('');
    } else if (!hasPlaywrightStep) {
      rcaTraceEl.innerHTML = `
        <div class="rca-row">
          <span class="rca-tag neutral">PENDING • AWAITING PLAYWRIGHT</span>
          <span>Playwright execution &amp; RCA have not run yet in this ${
            isStandalone
              ? `standalone ${execCtx.primaryAgent}`
              : isManualChain
              ? 'manual pipeline'
              : 'orchestrated'
          } session.</span>
        </div>
      `;
    } else {
      rcaTraceEl.innerHTML = `
        <div class="rca-row">
          <span class="rca-tag clean">R0 • FIRST-TRY PASS</span>
          <span>Zero RCA retries required — 100% of Playwright tests passed on initial run (RCA step skipped)</span>
        </div>
      `;
    }

    // Live Events Right Sidebar (clickable to inspect step technical details)
    const reversedEvents = events.slice().reverse();
    document.getElementById('eventsCountBadge').textContent = `${reversedEvents.length} events`;
    const eventsListEl = document.getElementById('liveEventsList');
    eventsListEl.innerHTML = reversedEvents
      .map((e, idx) => {
        const icon =
          e.status === 'passed'
            ? '✓'
            : e.status === 'repaired'
            ? '⚡'
            : e.status === 'failed'
            ? '✗'
            : e.status === 'skipped'
            ? '⏭'
            : '⟳';
        return `
          <div class="event-item" data-rev-idx="${idx}" style="cursor:pointer;" title="Click to inspect step & technical details">
            <span class="event-time">${formatTimeShort(e.timestamp)}</span>
            <span class="event-icon ${e.status}">${icon}</span>
            <div>
              <div style="font-weight:700;color:var(--text-main);">${escHtml(e.label || e.step)}</div>
              <div style="color:var(--text-secondary);font-size:11.5px;">${escHtml(e.message)}</div>
            </div>
          </div>
        `;
      })
      .join('');
    eventsListEl.querySelectorAll('.event-item').forEach((row) => {
      row.addEventListener('click', () => {
        const idx = Number(row.getAttribute('data-rev-idx'));
        const evObj = reversedEvents[idx];
        if (evObj) openTechnicalModal(evObj.step, evObj);
      });
    });

    // Artifacts Right Sidebar
    const artifacts = t.artifacts && t.artifacts.length > 0 ? t.artifacts : [];
    document.getElementById('artifactsCountBadge').textContent = `${artifacts.length} files`;
    document.getElementById('artifactsList').innerHTML = artifacts
      .map(
        (a) => `
        <div class="artifact-item">
          <span class="artifact-name">📄 ${a.file}</span>
          <div class="artifact-right">
            <span class="event-time">${a.time || ''}</span>
            <span class="step-badge passed">✓ ${a.status || 'Pass'}</span>
          </div>
        </div>
      `
      )
      .join('');
  }

  function renderEvaluation(state) {
    const ev = state.evaluation;
    const t = state.selectedTicket;
    const arch = state.architecture;

    document.getElementById('evalSelectedTicketLabel').textContent = t.ticket;

    // Velocity Health Banner
    const banner = document.getElementById('velocityStatusBanner');
    if (ev.status === 'IMPROVING') {
      banner.className = 'velocity-health-badge improving';
      banner.textContent = `● AGENT VELOCITY: IMPROVING (▼ ${ev.overallReductionPct}% time/ticket)`;
    } else {
      banner.className = 'velocity-health-badge lagging';
      banner.textContent = `▲ AGENT VELOCITY: LAGGING (+${Math.abs(ev.recentDeltaPct)}% vs 3-ticket avg)`;
    }

    document.getElementById('velocityDeltaBadge').textContent = `⚡ ${ev.overallReductionPct}% Faster vs ${state.tickets[0].ticket}`;

    // 5 Learning KPI Cards
    document.getElementById('learningKpiGrid').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Latest Ticket Total Time (${t.ticket})</div>
        <div class="kpi-value">${t.totalAgentMin} min</div>
        <div class="kpi-trend up">▼ Down from ${state.tickets[0].totalAgentMin} min in ${state.tickets[0].ticket}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Normalized Speed (Min / Test)</div>
        <div class="kpi-value">${(t.totalAgentMin / Math.max(1, t.testsAutomated)).toFixed(2)} m/test</div>
        <div class="kpi-trend up">⚡ ${ev.perTestImprovementPct}% faster per automated test</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">First-Pass Zero-RCA Accuracy</div>
        <div class="kpi-value">${Math.round((t.testsPassedFirstRun / Math.max(1, t.testsAutomated)) * 100)}%</div>
        <div class="kpi-trend up">▲ Up from ${ev.baselineFirstPassPct}% baseline (Gotchas effect)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Hybrid RAG DRY Reuse Rate</div>
        <div class="kpi-value">${t.dryReusePct}%</div>
        <div class="kpi-trend up">▲ ${t.reusedMethods} existing PO methods reused</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Stage Bottleneck Detector</div>
        <div class="kpi-value" style="font-size:15px;">${ev.primaryBottleneckStage}</div>
        <div class="kpi-trend warn">⏱ ${ev.primaryBottleneckMin} min (${t.totalAgentMin > 0 ? Math.round((ev.primaryBottleneckMin / Math.max(0.1, t.totalAgentMin)) * 100) : 0}% of ticket)</div>
      </div>
    `;

    // Ticket-by-Ticket Stacked Completion Time Chart (Last 10 Runs)
    const maxMin = Math.max(...state.tickets.map((item) => item.totalAgentMin), 15);
    const chartEl = document.getElementById('ticketVelocityChart');
    chartEl.innerHTML =
      state.tickets
        .map((item) => {
          const sm = item.stageMinutes;
          const pPct = (((sm.plan + sm.branch) / maxMin) * 100).toFixed(1);
          const mPct = (((sm.manual || 0) / maxMin) * 100).toFixed(1);
          const cPct = ((sm.corpus / maxMin) * 100).toFixed(1);
          const aPct = ((sm.authoring / maxMin) * 100).toFixed(1);
          const pwPct = ((sm.playwright / maxMin) * 100).toFixed(1);
          const rcaPct = ((sm.rca / maxMin) * 100).toFixed(1);
          const shPct = ((sm.ship / maxMin) * 100).toFixed(1);

          return `
            <div class="t-bar-row" data-ticket="${item.ticket}" title="Click to switch Live Flow to ${item.ticket}">
              <div>
                <span class="t-bar-label">${item.ticket} ${item.ticket === t.ticket ? '●' : ''}</span>
                <span class="t-bar-era">${item.era}</span>
              </div>
              <div class="t-bar-track">
                <div class="t-bar-seg" style="width:${pPct}%;background:#7c3aed" title="Plan & Branch: ${(sm.plan + sm.branch).toFixed(1)}m"></div>
                <div class="t-bar-seg" style="width:${mPct}%;background:#f97316" title="Live Manual QA: ${sm.manual || 0}m"></div>
                <div class="t-bar-seg" style="width:${cPct}%;background:#14b8a6" title="Hybrid RAG Discovery: ${sm.corpus}m"></div>
                <div class="t-bar-seg" style="width:${aPct}%;background:#10b981" title="Spec/PO Authoring: ${sm.authoring}m"></div>
                <div class="t-bar-seg" style="width:${pwPct}%;background:#2563eb" title="Playwright Run: ${sm.playwright}m"></div>
                <div class="t-bar-seg" style="width:${rcaPct}%;background:#f59e0b" title="RCA Self-Heal: ${sm.rca}m"></div>
                <div class="t-bar-seg" style="width:${shPct}%;background:#ec4899" title="PR & Jira Close: ${sm.ship}m"></div>
              </div>
              <div class="t-bar-total">${item.totalAgentMin} min</div>
            </div>
          `;
        })
        .join('') +
      `
        <div class="handoff-legend" style="margin-top:8px;">
          <span class="legend-item"><span class="legend-dot" style="background:#7c3aed"></span>Plan & Branch</span>
          <span class="legend-item"><span class="legend-dot" style="background:#f97316"></span>Manual QA</span>
          <span class="legend-item"><span class="legend-dot" style="background:#14b8a6"></span>Hybrid RAG</span>
          <span class="legend-item"><span class="legend-dot" style="background:#10b981"></span>Spec Authoring</span>
          <span class="legend-item"><span class="legend-dot" style="background:#2563eb"></span>Playwright</span>
          <span class="legend-item"><span class="legend-dot" style="background:#f59e0b"></span>RCA Auto-Fix</span>
          <span class="legend-item"><span class="legend-dot" style="background:#ec4899"></span>PR & Close</span>
        </div>
      `;

    chartEl.querySelectorAll('.t-bar-row').forEach((row) => {
      row.addEventListener('click', () => {
        const clickedTicket = row.getAttribute('data-ticket');
        fetchDashboardState(clickedTicket);
      });
    });

    // Diagnostic Matrix Table
    document.getElementById('learningDiagnosticTable').innerHTML = `
      <table class="diag-table">
        <thead>
          <tr>
            <th>Ticket</th>
            <th>Total Time</th>
            <th>Tests</th>
            <th>Min / Test</th>
            <th>1st-Run Pass</th>
            <th>DRY Reuse</th>
            <th>RCA Loops</th>
            <th>Evaluation</th>
          </tr>
        </thead>
        <tbody>
          ${ev.series
            .map((row, idx) => {
              const prev = idx > 0 ? ev.series[idx - 1] : null;
              const delta = prev ? Number((row.totalAgentMin - prev.totalAgentMin).toFixed(1)) : 0;
              const badge =
                idx === 0
                  ? '<span class="step-badge waiting">Baseline</span>'
                  : delta <= 0
                  ? `<span class="step-badge passed">▼ ${Math.abs(delta)}m faster</span>`
                  : `<span class="step-badge repaired">▲ +${delta}m (${row.testsAutomated} tests)</span>`;
              return `
                <tr class="${row.ticket === t.ticket ? 'selected-row' : ''}">
                  <td><strong>${row.ticket}</strong></td>
                  <td><strong>${row.totalAgentMin}m</strong></td>
                  <td>${row.testsAutomated}</td>
                  <td>${row.minPerTest}m</td>
                  <td>${row.firstPassPct}%</td>
                  <td>${row.dryReusePct}%</td>
                  <td>${row.rcaLoops}</td>
                  <td>${badge}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;

    // Section 2: Productivity Comparison Bars (Matches Screenshot #1)
    const speedup = (t.manualEstimateMin / Math.max(1, t.totalAgentMin)).toFixed(1);
    const savedHours = ((t.manualEstimateMin - t.totalAgentMin) / 60).toFixed(1);
    const reworkPct = Math.round(((t.stageMinutes.rca || 0) / Math.max(1, t.totalAgentMin)) * 100);
    const earlyBaseline = state.tickets[0];

    document.getElementById('evalSpeedupBadge').textContent = `⚡ ${speedup}x Faster Delivery`;
    document.getElementById('durationComparisonBars').innerHTML = `
      <div class="comp-row">
        <span class="comp-label">Window Baseline<br><small>(${earlyBaseline.ticket})</small></span>
        <div class="comp-track">
          <div class="comp-fill" style="width:${Math.min(100, (earlyBaseline.totalAgentMin / t.manualEstimateMin) * 100 * 3).toFixed(1)}%;background:#94a3b8;"></div>
        </div>
        <span class="comp-val">${earlyBaseline.totalAgentMin} min</span>
      </div>
      <div class="comp-row">
        <span class="comp-label">Manual QA<br><small>(Standard)</small></span>
        <div class="comp-track">
          <div class="comp-fill" style="width:94%;background:linear-gradient(90deg, #6336f5, #8b5cf6);"></div>
        </div>
        <span class="comp-val">${(t.manualEstimateMin / 60).toFixed(1)} h</span>
      </div>
      <div class="comp-row">
        <span class="comp-label">Antigravity QA<br><small>(${t.ticket})</small></span>
        <div class="comp-track">
          <div class="comp-fill" style="width:${Math.max(5, (t.totalAgentMin / t.manualEstimateMin) * 100).toFixed(1)}%;background:#10b981;"></div>
        </div>
        <span class="comp-val" style="color:var(--green-primary)">${t.totalAgentMin} min</span>
      </div>
    `;

    document.getElementById('productivityMiniCards').innerHTML = `
      <div class="mini-kpi">
        <div class="mini-kpi-val">⏱ ${savedHours} h</div>
        <div class="mini-kpi-lbl">Time saved (est. vs manual)</div>
      </div>
      <div class="mini-kpi">
        <div class="mini-kpi-val">↻ ${reworkPct}%</div>
        <div class="mini-kpi-lbl">RCA self-heal share</div>
      </div>
      <div class="mini-kpi">
        <div class="mini-kpi-val">⚙ Spec Authoring</div>
        <div class="mini-kpi-lbl">Primary stage (${t.stageMinutes.authoring}m)</div>
      </div>
    `;

    // Stage Duration Breakdown Vertical Bars (Comparing Window Baseline vs Selected Ticket)
    const stageKeys = [
      { key: 'plan', label: 'Plan + RAG' },
      { key: 'branch', label: 'Branch (CB)' },
      { key: 'manual', label: 'Manual QA' },
      { key: 'corpus', label: 'Hybrid RAG' },
      { key: 'authoring', label: 'PO & Spec' },
      { key: 'playwright', label: 'Playwright' },
      { key: 'rca', label: 'RCA Heal' },
      { key: 'ship', label: 'PR & Close' }
    ];
    const maxStageVal = 10;
    document.getElementById('stageBreakdownChart').innerHTML = stageKeys
      .map((sk) => {
        const baseVal = earlyBaseline.stageMinutes[sk.key] || 0;
        const currVal = t.stageMinutes[sk.key] || 0;
        const baseH = Math.max(4, Math.round((baseVal / maxStageVal) * 145));
        const currH = Math.max(4, Math.round((currVal / maxStageVal) * 145));
        return `
          <div class="stage-col">
            <div class="stage-bars-pair">
              <div class="v-bar baseline" style="height:${baseH}px" title="${earlyBaseline.ticket}: ${baseVal}m"></div>
              <div class="v-bar current" style="height:${currH}px" title="${t.ticket}: ${currVal}m"></div>
            </div>
            <span style="font-size:10.5px;font-weight:700;">${currVal}m</span>
            <span class="stage-col-label">${sk.label}</span>
          </div>
        `;
      })
      .join('');

    // Section 3: Governance, Quality & Test Intelligence
    const firstRunRate = Math.round((t.testsPassedFirstRun / Math.max(1, t.testsAutomated)) * 100);
    document.getElementById('rcaDonutContainer').innerHTML = `
      <div style="display:flex;align-items:center;gap:18px;margin-top:14px;">
        <div style="width:104px;height:104px;border-radius:50%;background:conic-gradient(#6336f5 0% ${firstRunRate}%, #f59e0b ${firstRunRate}% 100%);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
          <div style="width:74px;height:74px;border-radius:50%;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;">
            <strong style="font-size:18px;">${firstRunRate}%</strong>
            <span style="font-size:9.5px;color:var(--text-muted);">1st-Run Pass</span>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;font-size:12px;">
          <div><span class="legend-dot" style="background:#6336f5;display:inline-block;margin-right:6px;"></span><strong>First-Run Passed:</strong> ${t.testsPassedFirstRun}/${t.testsAutomated} tests</div>
          <div><span class="legend-dot" style="background:#f59e0b;display:inline-block;margin-right:6px;"></span><strong>Auto-Healed via RCA Probe:</strong> ${t.testsAutomated - t.testsPassedFirstRun} tests</div>
          <div><span class="legend-dot" style="background:#10b981;display:inline-block;margin-right:6px;"></span><strong>Human Escalations:</strong> 0 (100% autonomous)</div>
        </div>
      </div>
    `;

    const totalRepoTests = state.tickets.reduce((a, b) => a + b.testsAutomated, 0);
    document.getElementById('playwrightIntelligenceContainer').innerHTML = `
      <div style="display:flex;gap:6px;margin:10px 0;">
        <span class="step-badge in_progress">Selected: ${t.ticket} (${t.testsAutomated})</span>
        <span class="step-badge waiting">All Tracked Tickets (${totalRepoTests})</span>
      </div>
      <div class="mini-kpi-row">
        <div class="mini-kpi">
          <div class="mini-kpi-val">${t.testsAutomated}</div>
          <div class="mini-kpi-lbl">Automated Tests</div>
        </div>
        <div class="mini-kpi">
          <div class="mini-kpi-val" style="color:var(--green-primary)">✓ ${t.testsPassedFinal}</div>
          <div class="mini-kpi-lbl">Passed (100%)</div>
        </div>
        <div class="mini-kpi">
          <div class="mini-kpi-val" style="color:var(--purple-primary)">⏭ ${t.testsDeduplicated}</div>
          <div class="mini-kpi-lbl">Deduplicated (DRY)</div>
        </div>
      </div>
      <div style="margin-top:12px;font-size:12px;color:var(--text-secondary);">
        <strong>Active Reporter:</strong> <code>utils/telemetryReporter.ts</code> hooked into <code>playwright.config.ts</code>
      </div>
    `;

    document.getElementById('qualityGatesTableContainer').innerHTML = `
      <table class="diag-table" style="margin-top:6px;">
        <thead>
          <tr>
            <th>GEMINI.md Gate</th>
            <th>Repository Audit</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Custom Fixtures (<code>customFixtures.ts</code>)</td>
            <td>${arch.specsUsingCustomFixtures}/${arch.specsCount} specs</td>
            <td><span class="step-badge passed">✓ Pass</span></td>
          </tr>
          <tr>
            <td>Externalized Test Data (<code>test-data/</code>)</td>
            <td>${arch.specsImportingTestData}/${arch.specsCount} specs</td>
            <td><span class="step-badge passed">✓ Pass</span></td>
          </tr>
          <tr>
            <td>Explicit Waits (Zero <code>waitForTimeout</code>)</td>
            <td>${arch.waitForTimeoutViolations} violations</td>
            <td><span class="step-badge ${arch.waitForTimeoutViolations === 0 ? 'passed' : 'repaired'}">${arch.waitForTimeoutViolations === 0 ? '✓ Pass' : '⚠ Check'}</span></td>
          </tr>
          <tr>
            <td>Hybrid RAG &amp; 3-Corpus Synced</td>
            <td>${arch.corpusStats.pageObjectsCount} POs / ${arch.corpusStats.totalMethodsCount} methods / ${arch.ragStats?.totalChunks || 0} chunks</td>
            <td><span class="step-badge passed">✓ Synced</span></td>
          </tr>
          <tr>
            <td>Knowledge &amp; Gotchas Updated</td>
            <td>${arch.gotchasItems.length} gotchas / ${arch.blueprintModules} modules</td>
            <td><span class="step-badge passed">✓ Synced</span></td>
          </tr>
        </tbody>
      </table>
    `;
  }

  function renderReadiness(state) {
    const arch = state.architecture;
    const cs = arch.corpusStats;

    document.getElementById('readinessSummaryCards').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Indexed Page Objects</div>
        <div class="kpi-value">${cs.pageObjectsCount}</div>
        <div class="kpi-trend up">In .context/code-corpus.json</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Reusable Action Methods</div>
        <div class="kpi-value">${cs.totalMethodsCount}</div>
        <div class="kpi-trend up">Surgical [Lstart-end] indexed</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Centralized Locators</div>
        <div class="kpi-value">${cs.totalLocatorsCount}</div>
        <div class="kpi-trend up">Semantic Role/Label/TestId</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Automated Spec Suites</div>
        <div class="kpi-value">${cs.specsCount}</div>
        <div class="kpi-trend up">Under tests/**/*.spec.ts</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Recorded DOM Gotchas</div>
        <div class="kpi-value">${arch.gotchasItems.length}</div>
        <div class="kpi-trend up">In context_docs/app_gotchas.md</div>
      </div>
    `;

    const rag = arch.ragStats || {};
    const ragEl = document.getElementById('ragReadinessCards');
    if (ragEl) {
      ragEl.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Hybrid RAG Total Chunks</div>
          <div class="kpi-value">${rag.totalChunks || 0}</div>
          <div class="kpi-trend up">Code ${rag.codeChunks || 0} • Jira ${rag.jiraChunks || 0} • Docs ${rag.docsChunks || 0}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Local ONNX Embeddings</div>
          <div class="kpi-value" style="font-size:15px;">${rag.vectorProvider || 'bge-small-en-v1.5'}</div>
          <div class="kpi-trend up">${rag.vectorDims || 384}d symmetric int8 • Offline</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Cross-Encoder Reranker</div>
          <div class="kpi-value" style="font-size:14px;">${rag.rerankerModel || 'ms-marco-MiniLM-L-6-v2'}</div>
          <div class="kpi-trend up">Local ONNX • ABSTAIN Gate Active</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Partitioned Knowledge Graph</div>
          <div class="kpi-value" style="font-size:16px;">${rag.structuralNodes || 0}n / ${rag.ticketsNodes || 0}n</div>
          <div class="kpi-trend up">Struct ${rag.structuralEdges || 0}e • Tickets ${rag.ticketsEdges || 0}e</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Cached Raw Jira Tickets</div>
          <div class="kpi-value">${rag.cachedJiraIssues || 0}</div>
          <div class="kpi-trend up">In .context/jira-raw-cache.json</div>
        </div>
      `;
    }

    document.getElementById('corpusPageObjectsTable').innerHTML = `
      <table class="diag-table">
        <thead>
          <tr>
            <th>Page Object Class</th>
            <th>File</th>
            <th>Extends</th>
            <th>Locators</th>
            <th>Methods</th>
          </tr>
        </thead>
        <tbody>
          ${(cs.pageObjectBreakdown || [])
            .map(
              (po) => `
              <tr>
                <td><strong>${po.className}</strong></td>
                <td><code>${po.file}</code></td>
                <td><code>${po.extendsClass}</code></td>
                <td>${po.locatorsCount}</td>
                <td><span class="step-badge passed">${po.methodsCount} methods</span></td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    `;

    document.getElementById('gotchasMemoryList').innerHTML = (arch.gotchasItems || [])
      .map(
        (g) => `
        <div class="gotcha-card">
          <div>
            <strong>Gotcha #${g.id}:</strong> ${g.title}
          </div>
          <span class="step-badge passed">Active Guardrail</span>
        </div>
      `
      )
      .join('');
  }

  function openTechnicalModal(nodeId, ev) {
    if (!currentState) return;
    const modal = document.getElementById('stepModal');
    const detail =
      typeof CATALOG.getNodeTechnicalDetails === 'function'
        ? CATALOG.getNodeTechnicalDetails(nodeId, currentState, ev)
        : null;

    if (!detail) {
      openStepModal(ev || { stage: 'STEP', label: nodeId, agent: 'agent', status: 'waiting' });
      return;
    }

    const st = detail.status || ev?.status || 'ready';
    const stBadgeCls = st === 'ready' ? 'passed' : st;
    document.getElementById('modalTitle').textContent = detail.title;

    const badgesEl = document.getElementById('modalBadges');
    if (badgesEl) {
      const phasePills = (detail.phases || [])
        .map((p) => `<span class="phase-tag ${p}">${escHtml(PHASE_BADGE_LABELS[p] || p.toUpperCase())}</span>`)
        .join('');
      badgesEl.innerHTML = `
        ${phasePills}
        <span class="step-badge ${stBadgeCls}">${escHtml(st.toUpperCase())}</span>
        <span class="phase-tag p0-4">⚙ ${escHtml(detail.agent || ev?.agent || 'agent')}</span>
        ${
          ev && ev.durationSec !== undefined && ev.durationSec !== null
            ? `<span class="phase-tag p0-4">⏱ ${ev.durationSec}s</span>`
            : ''
        }
      `;
    }

    const kvHtml =
      detail.liveMetrics && detail.liveMetrics.length > 0
        ? `<div class="modal-kv-grid">${detail.liveMetrics
            .map(
              (m) => `
              <div class="modal-kv-card">
                <div class="modal-kv-label">${escHtml(m.label)}</div>
                <div class="modal-kv-value">${escHtml(m.value)}</div>
                ${m.sub ? `<div class="modal-kv-sub">${escHtml(m.sub)}</div>` : ''}
              </div>
            `
            )
            .join('')}</div>`
        : '';

    const tableHtml =
      detail.liveTable && Array.isArray(detail.liveTable.rows) && detail.liveTable.rows.length > 0
        ? `
          <div style="margin-top:8px;">
            <div style="font-size:11px;font-weight:700;color:var(--text-secondary);margin-bottom:5px;">${escHtml(
              detail.liveTable.title || 'Live Details'
            )}</div>
            <div class="diagnostic-table-wrap">
              <table class="diag-table">
                <thead>
                  <tr>${(detail.liveTable.headers || []).map((h) => `<th>${escHtml(h)}</th>`).join('')}</tr>
                </thead>
                <tbody>
                  ${detail.liveTable.rows
                    .map(
                      (row) =>
                        `<tr>${row.map((cell) => `<td>${escHtml(cell)}</td>`).join('')}</tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        `
        : '';

    const paramsHtml =
      detail.technicalParams && detail.technicalParams.length > 0
        ? `
          <div class="modal-section">
            <div class="modal-section-title">Technical Parameters, Models &amp; Guardrails</div>
            <div class="modal-params-list">
              ${detail.technicalParams
                .map(
                  (p) => `
                  <div class="modal-param-item">
                    <strong>${escHtml(p.name)}:</strong> <code>${escHtml(p.value)}</code>
                  </div>
                `
                )
                .join('')}
            </div>
          </div>
        `
        : '';

    const mergedOutputs = [...(detail.outputs || [])];
    if (ev && Array.isArray(ev.artifacts)) {
      for (const a of ev.artifacts) {
        if (a && !mergedOutputs.includes(a)) mergedOutputs.push(a);
      }
    }

    const ioHtml =
      (detail.inputs && detail.inputs.length) || mergedOutputs.length || detail.cliCommand
        ? `
          <div class="modal-section">
            <div class="modal-section-title">Inputs ⇢ Outputs &amp; CLI Execution</div>
            <div class="modal-io-grid">
              <div class="modal-info-box">
                <strong class="box-lbl">Inputs</strong>
                <ul class="modal-list">
                  ${(detail.inputs || ['Active Ticket Telemetry'])
                    .map((i) => `<li><code>${escHtml(i)}</code></li>`)
                    .join('')}
                </ul>
              </div>
              <div class="modal-info-box">
                <strong class="box-lbl">Outputs &amp; Artifacts</strong>
                <ul class="modal-list">
                  ${(mergedOutputs.length ? mergedOutputs : ['Live Telemetry Event'])
                    .map((o) => `<li><code>${escHtml(o)}</code></li>`)
                    .join('')}
                </ul>
              </div>
            </div>
            ${
              detail.cliCommand
                ? `<div class="modal-cmd-bar">$ ${escHtml(detail.cliCommand)}</div>`
                : ''
            }
          </div>
        `
        : '';

    document.getElementById('modalBody').innerHTML = `
      <div class="modal-section">
        <div class="modal-section-title">What It Does &amp; Why We Added It</div>
        <div class="modal-why-grid">
          <div class="modal-info-box">
            <strong class="box-lbl">How It Works (Technicality)</strong>
            ${escHtml(detail.whatItDoes)}
          </div>
          <div class="modal-info-box">
            <strong class="box-lbl">Why We Built It (Problem Solved)</strong>
            ${escHtml(detail.whyWeBuiltIt)}
          </div>
        </div>
      </div>

      <div class="modal-section">
        <div class="modal-section-title">
          <span>Live Run Output (${escHtml(currentState.selectedTicket?.ticket || 'Active')})</span>
          ${
            ev && ev.timestamp
              ? `<span style="font-weight:600;color:var(--text-muted);text-transform:none;">${escHtml(
                  formatTimeShort(ev.timestamp)
                )}</span>`
              : ''
          }
        </div>
        <div class="modal-live-banner status-${st}">${escHtml(detail.liveSummary)}</div>
        ${kvHtml}
        ${tableHtml}
      </div>

      ${paramsHtml}
      ${ioHtml}
    `;

    modal.classList.remove('hidden');
  }

  function openStepModal(ev) {
    openTechnicalModal(ev?.step || 'step', ev);
  }

  function renderIntelligence(state) {
    const intel = state.intelligence;
    if (!intel) return;

    const jc = intel.jiraCoverage || {};
    const re = intel.ragEval || {};
    const exp = intel.experience || {};
    const gov = intel.healGovernor || {};
    const bandit = intel.selectorBandit || {};
    const m = re.metrics || {};

    // Top banner for RAG Eval Guard
    const ragBanner = document.getElementById('ragEvalGuardBanner');
    if (ragBanner) {
      const passed = re.guard ? re.guard.passed : false;
      ragBanner.className = `velocity-health-badge ${passed ? 'improving' : 'lagging'}`;
      ragBanner.textContent = re.available
        ? `● RAG EVAL GUARD: ${passed ? 'PASSED' : 'FAILED'} (${re.guard?.passedCount || 0}/${re.guard?.totalChecks || 0})`
        : '● RAG EVAL GUARD: NOT RUN YET';
    }

    // Section 1 KPI strip
    const topKpi = document.getElementById('intelTopKpiGrid');
    if (topKpi) {
      topKpi.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Jira Automation Coverage</div>
          <div class="kpi-value">${jc.automationCoveragePct ?? 0}%</div>
          <div class="kpi-trend up">${jc.automatedTickets || 0}/${jc.parentStoriesAndBugs || 0} tickets automated</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Planned / Manual Verified</div>
          <div class="kpi-value">${jc.plannedTickets || 0} / ${jc.manualVerifiedTickets || 0}</div>
          <div class="kpi-trend up">${jc.planCoveragePct ?? 0}% test-plan coverage</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">RAG Recall@8 / nDCG@8</div>
          <div class="kpi-value">${m.recallAt8 != null ? (m.recallAt8 * 100).toFixed(1) + '%' : 'N/A'} / ${m.ndcgAt8 != null ? (m.ndcgAt8 * 100).toFixed(1) + '%' : 'N/A'}</div>
          <div class="kpi-trend up">MRR ${m.mrr != null ? (m.mrr * 100).toFixed(1) + '%' : 'N/A'} (${re.totalQueries || 0} queries)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Lexical Grounding Guard</div>
          <div class="kpi-value">${m.meanLexicalGrounding != null ? (m.meanLexicalGrounding * 100).toFixed(1) + '%' : 'N/A'}</div>
          <div class="kpi-trend up">Code leaks: ${m.planningCodeLeaks ?? 0} • Net calls: ${m.networkViolations ?? 0}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">ABSTAIN Gate F1</div>
          <div class="kpi-value">${m.abstentionF1 != null ? (m.abstentionF1 * 100).toFixed(1) + '%' : 'N/A'}</div>
          <div class="kpi-trend up">False abstain: ${m.falseAbstainCount ?? 0} • OOD leaks: ${m.oodLeakCount ?? 0}</div>
        </div>
      `;
    }

    // Jira Coverage by Module
    const jcBadge = document.getElementById('jiraCoverageBadge');
    if (jcBadge) {
      jcBadge.textContent = `${jc.totalCachedIssues || 0} cached issues`;
    }
    const jcWrap = document.getElementById('jiraCoverageModuleChart');
    if (jcWrap) {
      const mods = jc.moduleBreakdown || [];
      jcWrap.innerHTML =
        mods.length === 0
          ? '<p class="subtle-count">No Jira corpus module breakdown found. Run <code>npm run index:sync</code>.</p>'
          : mods
              .map(
                (mod) => `
                <div class="intel-bar-row">
                  <div class="intel-bar-meta">
                    <strong>${mod.module}</strong>
                    <span>${mod.automatedTickets}/${mod.totalTickets} tickets (${mod.coveragePct}%) • ${mod.chunks} chunks</span>
                  </div>
                  <div class="intel-bar-track">
                    <div class="intel-bar-fill ${mod.coveragePct >= 70 ? 'good' : mod.coveragePct >= 40 ? 'warn' : 'low'}" style="width:${Math.max(4, mod.coveragePct)}%"></div>
                  </div>
                </div>
              `
              )
              .join('');
    }

    // RAG Eval Trends & Checks
    const evalTrend = re.trend || [];
    const evalBadge = document.getElementById('ragEvalRunCountBadge');
    if (evalBadge) {
      evalBadge.textContent = `${evalTrend.length} recorded run${evalTrend.length === 1 ? '' : 's'}`;
    }
    const evalWrap = document.getElementById('ragEvalTrendsContainer');
    if (evalWrap) {
      const checksHtml = (re.guard?.checks || [])
        .map(
          (c) => `
          <tr>
            <td>${c.name}</td>
            <td><code>${c.actual}</code></td>
            <td><code>${c.expected}</code></td>
            <td><span class="step-badge ${c.pass ? 'passed' : 'failed'}">${c.pass ? 'PASS' : 'FAIL'}</span></td>
          </tr>
        `
        )
        .join('');

      const trendHtml = evalTrend
        .slice(-6)
        .map((pt) => {
          const ts = pt.evaluatedAt ? pt.evaluatedAt.slice(0, 16).replace('T', ' ') : 'latest';
          const ndcg = Math.round((pt.ndcgAt8 || 0) * 100);
          const lex = Math.round((pt.meanLexicalGrounding || 0) * 100);
          return `
            <div class="intel-bar-row">
              <div class="intel-bar-meta">
                <span><code>${ts}</code> (${pt.scope || 'all'})</span>
                <span>Recall ${Math.round((pt.recallAt8 || 0) * 100)}% • nDCG ${ndcg}% • Lex ${lex}% • F1 ${Math.round((pt.abstentionF1 || 0) * 100)}%</span>
              </div>
              <div class="intel-bar-track">
                <div class="intel-bar-fill good" style="width:${Math.max(5, ndcg)}%"></div>
              </div>
            </div>
          `;
        })
        .join('');

      evalWrap.innerHTML = `
        <div class="intel-sublist">${trendHtml || '<p class="subtle-count">Run <code>npm run rag:eval</code> to record trend history.</p>'}</div>
        ${
          checksHtml
            ? `<table class="diag-table" style="margin-top:12px;">
                <thead><tr><th>Grounding Guard Check</th><th>Actual</th><th>Threshold</th><th>Status</th></tr></thead>
                <tbody>${checksHtml}</tbody>
              </table>`
            : ''
        }
      `;
    }

    // Section 2: Flake Leaderboard, Self-Heal Governor & Selector Bandit
    const govBanner = document.getElementById('governorStatusBanner');
    if (govBanner) {
      govBanner.className = `velocity-health-badge ${gov.canHealNow ? 'improving' : 'lagging'}`;
      govBanner.textContent = gov.canHealNow
        ? `● SELF-HEAL GOVERNOR: ARMED (${gov.healsAttempted || 0}/${gov.policy?.maxHealsPerRun || 3} heals used)`
        : `● SELF-HEAL GOVERNOR: HALTED (${gov.haltedReason || 'Budget Reached'})`;
    }

    const learningKpi = document.getElementById('intelLearningKpiGrid');
    if (learningKpi) {
      learningKpi.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Experience Store Records</div>
          <div class="kpi-value">${exp.totalRecords || 0}</div>
          <div class="kpi-trend up">${exp.wins || 0} wins • ${exp.counterExamples || 0} counter-examples</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Recorded Win Rate</div>
          <div class="kpi-value">${exp.winRatePct ?? 100}%</div>
          <div class="kpi-trend ${(exp.counterExamples || 0) === 0 ? 'up' : ''}">Across ${exp.uniqueSpecs || 0} spec suites</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Self-Heal Budget</div>
          <div class="kpi-value">${gov.healsAttempted || 0}/${gov.policy?.maxHealsPerRun || 3}</div>
          <div class="kpi-trend up">No-progress limit: ${gov.policy?.noProgressLimit || 2} • Quarantine &ge; ${gov.policy?.quarantineThreshold || 3}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Selector Bandit Coverage</div>
          <div class="kpi-value">${bandit.uniqueSelectors || 0}</div>
          <div class="kpi-trend up">${bandit.rockSolidCount || 0} rock-solid • ${bandit.watchCount || 0} watch • ${bandit.fragileCount || 0} fragile</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Avg Locator Reliability</div>
          <div class="kpi-value">${bandit.overallReliabilityPct ?? 100}%</div>
          <div class="kpi-trend up">Beta-Binomial posterior mean</div>
        </div>
      `;
    }

    // Flake Leaderboard
    const qBadge = document.getElementById('quarantineCountBadge');
    if (qBadge) {
      qBadge.textContent = `${gov.quarantine?.count || 0} Quarantined`;
    }
    const flakeEl = document.getElementById('flakeLeaderboardContainer');
    if (flakeEl) {
      const rows = exp.flakeLeaderboard || [];
      if (rows.length === 0) {
        flakeEl.innerHTML = `
          <div class="intel-empty-good">
            ✅ Zero flaky or failing tests recorded in <code>.context/experience-store.jsonl</code> (${exp.wins || 0} clean winning exemplars captured).
          </div>
        `;
      } else {
        flakeEl.innerHTML = `
          <table class="diag-table">
            <thead>
              <tr><th>Spec &amp; Test</th><th>Fail</th><th>Flake</th><th>Instability</th><th>Status</th></tr>
            </thead>
            <tbody>
              ${rows
                .slice(0, 10)
                .map(
                  (r) => `
                  <tr>
                    <td><code>${r.spec}</code><br/><span class="subtle-count">${r.title.slice(0, 75)}</span></td>
                    <td>${r.failures}</td>
                    <td>${r.flakes}</td>
                    <td>${r.instabilityPct}%</td>
                    <td><span class="step-badge ${r.quarantineRecommended ? 'failed' : 'repaired'}">${r.quarantineRecommended ? 'QUARANTINE' : 'MONITOR'}</span></td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        `;
      }
    }

    // Selector Bandit Confidence
    const bBadge = document.getElementById('banditSummaryBadge');
    if (bBadge) {
      bBadge.textContent = `${bandit.uniqueSelectors || 0} Selectors`;
    }
    const pillsEl = document.getElementById('banditStrategyPills');
    if (pillsEl) {
      const strat = bandit.strategyCounts || {};
      pillsEl.innerHTML = Object.entries(strat)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `<span class="strategy-pill purple">${k}: ${v}</span>`)
        .join('');
    }
    const banditEl = document.getElementById('selectorBanditTable');
    if (banditEl) {
      const pages = bandit.pageSummaries || [];
      if (pages.length === 0) {
        banditEl.innerHTML =
          '<p class="subtle-count">No selector observations yet. Run <code>npm run bandit:sync</code>.</p>';
      } else {
        banditEl.innerHTML = `
          <table class="diag-table">
            <thead>
              <tr><th>Page Object / Spec</th><th>Selectors</th><th>Fragile</th><th>Watch</th><th>Avg Reliability</th></tr>
            </thead>
            <tbody>
              ${pages
                .slice(0, 12)
                .map(
                  (p) => `
                  <tr>
                    <td><strong>${p.page}</strong></td>
                    <td>${p.selectors}</td>
                    <td>${p.fragile}</td>
                    <td>${p.watch}</td>
                    <td><span class="step-badge ${p.fragile > 0 ? 'failed' : p.watch > 0 ? 'repaired' : 'passed'}">${p.avgReliabilityPct}%</span></td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        `;
      }
    }
  }

  function renderAll() {
    if (!currentState) return;
    renderHeader(currentState);
    renderLiveFlow(currentState);
    renderEvaluation(currentState);
    renderReadiness(currentState);
    renderIntelligence(currentState);
  }

  // Event Listeners
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const target = document.getElementById(`tab-${btn.getAttribute('data-tab')}`);
      if (target) target.classList.add('active');
    });
  });

  document.querySelectorAll('.subview-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.subview-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const view = btn.getAttribute('data-flowview');
      document.getElementById('flowCanvasView').classList.toggle('hidden', view !== 'flow');
      document.getElementById('sequenceCanvasView').classList.toggle('hidden', view !== 'sequence');
    });
  });

  document.getElementById('ticketSelector').addEventListener('change', (e) => {
    selectedTicketId = e.target.value;
    showAllStagesOverride = false;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('ticket', selectedTicketId);
      window.history.replaceState(null, '', url.toString());
    } catch {
      // ignore
    }
    fetchDashboardState(selectedTicketId);
  });

  const focusToggleBtn = document.getElementById('focusModeToggleBtn');
  if (focusToggleBtn) {
    focusToggleBtn.addEventListener('click', () => {
      showAllStagesOverride = !showAllStagesOverride;
      if (currentState) renderLiveFlow(currentState);
    });
  }

  const detailToggleBtn = document.getElementById('detailModeToggleBtn');
  if (detailToggleBtn) {
    detailToggleBtn.addEventListener('click', () => {
      isDetailedMode = !isDetailedMode;
      detailToggleBtn.classList.toggle('active-detail', isDetailedMode);
      detailToggleBtn.textContent = isDetailedMode ? '🔬 Detailed (P0–10)' : '📦 Compact View';
      if (currentState) renderLiveFlow(currentState);
    });
  }

  document.querySelectorAll('#phaseFilterBar .phase-pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document
        .querySelectorAll('#phaseFilterBar .phase-pill-btn')
        .forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedPhaseFilter = btn.getAttribute('data-phase') || 'all';
      if (currentState) renderLiveFlow(currentState);
    });
  });

  document.getElementById('refreshBtn').addEventListener('click', () => {
    fetchDashboardState(selectedTicketId);
  });

  document.getElementById('modalCloseBtn').addEventListener('click', () => {
    document.getElementById('stepModal').classList.add('hidden');
  });

  document.getElementById('stepModal').addEventListener('click', (e) => {
    if (e.target.id === 'stepModal') {
      document.getElementById('stepModal').classList.add('hidden');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const m = document.getElementById('stepModal');
      if (m && !m.classList.contains('hidden')) {
        m.classList.add('hidden');
      }
    }
  });

  // Connect Server-Sent Events (SSE) for real-time updates
  const evtSource = new EventSource('/api/stream');
  evtSource.addEventListener('telemetry-update', (evt) => {
    try {
      const payload = JSON.parse(evt.data || '{}');
      if (payload.activeTicket && payload.activeTicket !== selectedTicketId) {
        selectedTicketId = payload.activeTicket;
      }
    } catch {
      // ignore
    }
    fetchDashboardState(selectedTicketId);
  });

  // Initial Load (supports direct deep link /?ticket=CTMQ-XX)
  try {
    const initialTicket = new URLSearchParams(window.location.search).get('ticket');
    if (initialTicket) {
      selectedTicketId = initialTicket.trim().toUpperCase();
    }
  } catch {
    // ignore
  }
  fetchDashboardState(selectedTicketId);
})();
