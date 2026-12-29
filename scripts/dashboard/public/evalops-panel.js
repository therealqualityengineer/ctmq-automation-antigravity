/* global EventSource, window, document, fetch */
(function () {
  const esc = (v) =>
    String(v === undefined || v === null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  let evalopsCache = null;
  let allTraces = [];

  function pct(val) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return 'N/A';
    return `${(Number(val) * 100).toFixed(1)}%`;
  }

  function renderScorecard(data) {
    const grid = document.getElementById('evalopsScorecardGrid');
    const banner = document.getElementById('evalopsGateBanner');
    if (!grid) return;

    const sc = data.scorecard || {};
    if (banner) {
      banner.className = `velocity-health-badge ${data.passed ? 'improving' : 'degrading'}`;
      banner.textContent = data.passed
        ? `● EVALOPS GATE: PASSING (${data.passedCount}/${data.totalChecks})`
        : `● EVALOPS GATE: BLOCKED (${data.passedCount}/${data.totalChecks})`;
    }

    const cards = [
      {
        label: '1. Retrieval & Grounding',
        val: pct(sc.retrievalGrounding?.recallAt8),
        sub: `nDCG@8 ${pct(sc.retrievalGrounding?.ndcgAt8)} · ABSTAIN F1 ${pct(sc.retrievalGrounding?.abstentionF1)} · Live ${pct(sc.retrievalGrounding?.liveRagGroundRate)}`
      },
      {
        label: '2. First-Pass (Pass@1) & Rework',
        val: pct(sc.firstPassAndRework?.passAt1Rate),
        sub: `Avg Score ${sc.firstPassAndRework?.avgOverallScore ?? 0}/100 · Avg Rework ${sc.firstPassAndRework?.avgReworkLoops ?? 0} · Decisions ${pct(sc.firstPassAndRework?.decisionAccuracyRate)}`
      },
      {
        label: '3. AC Faithfulness Rubric',
        val: `${Number(sc.acFaithfulness?.meanRubricScore || 0).toFixed(2)} / 5.0`,
        sub: `Passed ${sc.acFaithfulness?.rubricPassedCount ?? 0}/${sc.acFaithfulness?.rubricTotal ?? 0} · Misreads: ${sc.acFaithfulness?.totalMisreads ?? 0} · AC Map ${pct(sc.acFaithfulness?.avgAcTraceability)}`
      },
      {
        label: '4. Mutation Kill Proof',
        val: pct(sc.mutationStrength?.meanKillRate),
        sub: `${sc.mutationStrength?.passedSpecs ?? 0}/${sc.mutationStrength?.totalSpecs ?? 0} specs >= 75% synthetic fault kill rate`
      },
      {
        label: '5. Human Trust & Calibration',
        val: sc.humanTrust?.humanTrustRate !== null && sc.humanTrust?.humanTrustRate !== undefined
          ? pct(sc.humanTrust.humanTrustRate)
          : pct(sc.humanTrust?.goldenCalibrationRate),
        sub: `Reviewed: ${sc.humanTrust?.uniqueTicketsReviewed ?? 0} · Judge Agree: ${pct(sc.humanTrust?.judgeAgreementRate)} · Golden: ${pct(sc.humanTrust?.goldenCalibrationRate)}`
      }
    ];

    grid.innerHTML = cards
      .map(
        (c) => `
        <div class="kpi-mini-card">
          <div class="kpi-mini-label">${esc(c.label)}</div>
          <div class="kpi-mini-val">${esc(c.val)}</div>
          <div class="kpi-mini-sub">${esc(c.sub)}</div>
        </div>`
      )
      .join('');
  }

  function renderTraceTable() {
    const tableWrap = document.getElementById('evalopsTraceTable');
    const countLabel = document.getElementById('evalopsTraceCountLabel');
    const accBadge = document.getElementById('evalopsTraceAccuracyBadge');
    if (!tableWrap) return;

    const ticketVal = document.getElementById('evalopsTraceTicketFilter')?.value || 'ALL';
    const statusVal = document.getElementById('evalopsTraceStatusFilter')?.value || 'ALL';
    const errVal = document.getElementById('evalopsTraceErrorFilter')?.value || 'ALL';

    const filtered = allTraces.filter((t) => {
      if (ticketVal !== 'ALL' && t.ticket !== ticketVal) return false;
      if (statusVal !== 'ALL' && t.status !== statusVal) return false;
      if (errVal !== 'ALL' && t.errorType !== errVal) return false;
      return true;
    });

    if (countLabel) {
      countLabel.textContent = `${filtered.length} JSONL line(s) shown (${allTraces.length} total)`;
    }
    if (accBadge) {
      const passCnt = filtered.filter((t) => t.correct === true).length;
      const acc = filtered.length > 0 ? ((passCnt / filtered.length) * 100).toFixed(1) : '100.0';
      accBadge.textContent = `Decision Accuracy: ${acc}% (${passCnt}/${filtered.length})`;
    }

    if (filtered.length === 0) {
      tableWrap.innerHTML = '<div class="empty-note">No JSONL decision trace records match the current filter.</div>';
      return;
    }

    const rows = filtered
      .slice(0, 150)
      .map((t) => {
        const badgeCls = t.status === 'PASS' ? 'trace-pill-pass' : t.status === 'WARN' ? 'trace-pill-warn' : 'trace-pill-fail';
        const badgeTxt = `${t.status} (${t.correct ? 'true' : 'false'})`;
        const tsShort = (t.ts || '').replace('T', ' ').slice(5, 19);
        const errPill = t.errorType ? `<span class="trace-err-tag">${esc(t.errorType)}</span>` : '<span class="muted">—</span>';
        const rwPill = t.rework ? '<span class="trace-rework-tag">REWORK</span>' : '';
        return `
          <tr>
            <td class="mono">${esc(tsShort)}</td>
            <td><strong>${esc(t.ticket)}</strong></td>
            <td><span class="${badgeCls}">${esc(badgeTxt)}</span> ${rwPill}</td>
            <td class="mono">${esc(t.agent)}</td>
            <td class="mono">${esc(t.decisionType)}</td>
            <td>
              <div>${esc(t.action)}</div>
              <div class="trace-sub-line">Exp: ${esc(t.expected || '—')} &rarr; Act: ${esc(t.actual || '—')}</div>
            </td>
            <td>${errPill}</td>
          </tr>`;
      })
      .join('');

    tableWrap.innerHTML = `
      <table class="diag-table">
        <thead>
          <tr>
            <th>Timestamp</th>
            <th>Ticket</th>
            <th>Verdict</th>
            <th>Agent</th>
            <th>Decision Type</th>
            <th>Action &amp; Expected &rarr; Actual</th>
            <th>Error Tag</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  function renderTicketMatrix(data) {
    const wrap = document.getElementById('evalopsTicketMatrix');
    if (!wrap) return;
    const t1List = data.tier1?.tickets || [];
    const judgeMap = new Map((data.tier2?.judgments || []).map((j) => [j.ticket, j]));

    if (t1List.length === 0) {
      wrap.innerHTML = '<div class="empty-note">No graded tickets yet. Run <code>npm run eval:agent</code>.</div>';
      return;
    }

    const rows = t1List
      .map((r) => {
        const j = judgeMap.get(r.ticket);
        const rubric = j ? `${j.averageScore.toFixed(2)}/5` : '—';
        const misreads = j ? (j.misreadFlags || []).length : 0;
        return `
          <tr>
            <td><strong>${esc(r.ticket)}</strong></td>
            <td><strong>${r.overallScore}</strong>/100</td>
            <td>${r.metrics.passAt1 ? '<span class="trace-pill-pass">YES</span>' : '<span class="trace-pill-warn">NO</span>'}</td>
            <td>${r.metrics.reworkLoops}</td>
            <td>${Math.round(r.metrics.ragGroundRate * 100)}%</td>
            <td>${Math.round(r.metrics.acTraceability * 100)}%</td>
            <td>${esc(rubric)}</td>
            <td>${misreads === 0 ? '<span class="trace-pill-pass">0</span>' : `<span class="trace-pill-fail">${misreads}</span>`}</td>
          </tr>`;
      })
      .join('');

    wrap.innerHTML = `
      <table class="diag-table">
        <thead>
          <tr>
            <th>Ticket</th>
            <th>Tier 1</th>
            <th>Pass@1</th>
            <th>Rework</th>
            <th>RAG</th>
            <th>AC Map</th>
            <th>Rubric</th>
            <th>Misreads</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  function renderTaxonomyAndGate(data) {
    const barsWrap = document.getElementById('evalopsTaxonomyBars');
    const checksWrap = document.getElementById('evalopsGateChecksList');

    if (barsWrap) {
      const counts = data.errorTaxonomyCounts || {};
      const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      if (entries.length === 0) {
        barsWrap.innerHTML = '<div class="empty-note">Zero error taxonomy incidents recorded across evaluated tickets.</div>';
      } else {
        const maxVal = Math.max(...entries.map((e) => e[1]), 1);
        barsWrap.innerHTML = entries
          .map(([code, count]) => {
            const w = Math.max(8, Math.round((count / maxVal) * 100));
            return `
              <div class="intel-bar-row">
                <div class="intel-bar-meta">
                  <span class="trace-err-tag">${esc(code)}</span>
                  <span>${count} incident(s)</span>
                </div>
                <div class="intel-bar-track"><div class="intel-bar-fill warn" style="width:${w}%"></div></div>
              </div>`;
          })
          .join('');
      }
    }

    if (checksWrap) {
      const checks = data.checks || [];
      checksWrap.innerHTML = checks
        .map(
          (c) => `
          <div class="evalops-gate-item ${c.pass ? 'pass' : 'fail'}">
            <span>${c.pass ? '✅' : '❌'} ${esc(c.name)}</span>
            <span class="mono">${esc(c.actual)} (${esc(c.expected)})</span>
          </div>`
        )
        .join('');
    }
  }

  function populateSelectors(data) {
    const traceSel = document.getElementById('evalopsTraceTicketFilter');
    const auditSel = document.getElementById('auditTicketInput');
    const tickets = Array.from(
      new Set([
        ...(data.traces?.tickets || []),
        ...(data.tier1?.tickets || []).map((t) => t.ticket)
      ])
    ).sort();

    if (traceSel) {
      const prev = traceSel.value || 'ALL';
      traceSel.innerHTML =
        '<option value="ALL">All Tickets</option>' +
        tickets.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
      traceSel.value = tickets.includes(prev) ? prev : 'ALL';
    }
    if (auditSel) {
      const prev = auditSel.value;
      auditSel.innerHTML = tickets.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
      if (prev && tickets.includes(prev)) auditSel.value = prev;
    }
  }

  async function loadEvalOps(forceRefresh = false) {
    try {
      const [opsResp, traceResp] = await Promise.all([
        fetch(`/api/evalops${forceRefresh ? '?refresh=1' : ''}`),
        fetch('/api/evalops/traces?ticket=ALL')
      ]);
      if (!opsResp.ok) return;
      evalopsCache = await opsResp.json();
      const traceData = traceResp.ok ? await traceResp.json() : { traces: evalopsCache.traces?.recent || [] };
      allTraces = traceData.traces || [];

      populateSelectors(evalopsCache);
      renderScorecard(evalopsCache);
      renderTraceTable();
      renderTicketMatrix(evalopsCache);
      renderTaxonomyAndGate(evalopsCache);
    } catch {
      // Keep UI resilient if server restarts
    }
  }

  document.getElementById('evalopsRefreshBtn')?.addEventListener('click', () => loadEvalOps(true));
  document.getElementById('evalopsTraceTicketFilter')?.addEventListener('change', renderTraceTable);
  document.getElementById('evalopsTraceStatusFilter')?.addEventListener('change', renderTraceTable);
  document.getElementById('evalopsTraceErrorFilter')?.addEventListener('change', renderTraceTable);

  document.getElementById('evalopsAuditForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ticket = document.getElementById('auditTicketInput')?.value;
    const verdict = document.getElementById('auditVerdictInput')?.value || 'pass';
    const tag = document.getElementById('auditTagInput')?.value || '';
    const note = document.getElementById('auditNoteInput')?.value || '';
    const fb = document.getElementById('auditFeedbackMsg');
    if (!ticket) return;

    try {
      const resp = await fetch('/api/evalops/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket, verdict, tag: tag || null, note, manualOverride: verdict === 'fail' })
      });
      const out = await resp.json();
      if (resp.ok && out.ok) {
        if (fb) fb.textContent = `✅ Saved Human Audit for ${ticket} (${verdict.toUpperCase()})`;
        const noteEl = document.getElementById('auditNoteInput');
        if (noteEl) noteEl.value = '';
        await loadEvalOps(true);
      } else if (fb) {
        fb.textContent = `❌ Failed: ${out.error || 'Unknown error'}`;
      }
    } catch (err) {
      if (fb) fb.textContent = `❌ Error: ${err.message}`;
    }
  });

  // Load when EvalOps tab is clicked + subscribe to live SSE evalops-update events
  document.querySelectorAll('.tab-btn[data-tab="evalops"]').forEach((btn) => {
    btn.addEventListener('click', () => loadEvalOps(false));
  });

  const evtSource = new EventSource('/api/stream');
  evtSource.addEventListener('evalops-update', () => {
    const tab = document.getElementById('tab-evalops');
    if (tab && tab.classList.contains('active')) {
      loadEvalOps(true);
    }
  });

  // Warm initial load
  loadEvalOps(false);
})();
