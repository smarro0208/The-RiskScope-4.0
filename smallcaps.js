// ======================================================================
// SMALL-CAPS — radar live de capitalización pequeña/media
// ======================================================================

let scData = [];
let scFilters = { search: '', sortBy: 'chg1M', sortDir: 'desc' };

function normalizeLiveSmallcaps(trendingPayload) {
  const buckets = [
    ...(trendingPayload.gainers || []),
    ...(trendingPayload.losers || []),
    ...(trendingPayload.mostActive || []),
  ];

  const seen = new Set();
  return buckets
    .filter((item) => {
      if (!item?.symbol || seen.has(item.symbol)) return false;
      seen.add(item.symbol);
      return true;
    })
    .filter((item) => {
      const marketCap = Number(item.marketCap || 0);
      return marketCap >= 3e8 && marketCap <= 2.5e10;
    })
    .map((item) => ({
      t: item.symbol,
      n: item.name || item.symbol,
      s: item.sector || 'Unknown',
      e: item.quoteType || 'STK',
      marketCap: item.marketCap || null,
    }))
    .slice(0, 36);
}

async function cargarSmallcaps(force = false) {
  const statusEl = document.getElementById('smallcaps-status');
  const tbody = document.getElementById('smallcaps-tbody');
  if (!statusEl || !tbody) return;

  statusEl.innerHTML = '<span class="pulse"></span> Construyendo universo live de small-caps...';
  tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:40px;color:var(--text-muted);">Consultando el mercado en vivo...</td></tr>';

  if (location.protocol === 'file:') {
    statusEl.textContent = 'Despliega en Vercel para ver datos en vivo.';
    return;
  }

  try {
    const trendResponse = await fetch(`/api/trending${force ? `?t=${Date.now()}` : ''}`);
    if (!trendResponse.ok) throw new Error(`API respondió ${trendResponse.status}`);
    const trendPayload = await trendResponse.json();
    const universe = normalizeLiveSmallcaps(trendPayload);
    if (!universe.length) throw new Error('No encontré small-caps live suficientes');

    const symbols = universe.map((item) => item.t).join(',');
    const r = await fetch(`/api/screener?symbols=${symbols}${force ? '&t=' + Date.now() : ''}`);
    if (!r.ok) throw new Error(`API respondió ${r.status}`);
    const payload = await r.json();

    scData = payload.data.map((d) => {
      const meta = universe.find((s) => s.t === d.symbol) || {};
      if (!d.ok) return { ...meta, ...d, scoreObj: null };
      const scoreObj = window.riskUtils.calcularScore(d, meta.s || 'Unknown');
      return { ...meta, ...d, scoreObj };
    });

    const okCount = scData.filter((s) => s.ok).length;
    const failCount = scData.length - okCount;
    const ts = new Date(payload.timestamp).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    statusEl.innerHTML = `✓ <strong>${okCount}</strong> small-caps live evaluadas${failCount ? ` · ${failCount} fallaron` : ''} · Actualizado ${ts}`;
    renderSmallcaps();
  } catch (err) {
    statusEl.textContent = `Error: ${err.message}`;
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:40px;color:var(--danger);">
      No se pudieron cargar las small-caps live. Intenta de nuevo.</td></tr>`;
  }
}

function renderSmallcaps() {
  const tbody = document.getElementById('smallcaps-tbody');
  if (!tbody || !scData.length) return;

  let rows = scData.filter((s) => s.ok);
  if (scFilters.search) {
    const q = scFilters.search.toLowerCase();
    rows = rows.filter((r) => r.symbol.toLowerCase().includes(q) || (r.n || '').toLowerCase().includes(q));
  }

  const sortBy = scFilters.sortBy;
  rows.sort((a, b) => {
    let va;
    let vb;
    if (sortBy === 'score') {
      va = a.scoreObj?.total ?? 0;
      vb = b.scoreObj?.total ?? 0;
    } else {
      va = a[sortBy] ?? -Infinity;
      vb = b[sortBy] ?? -Infinity;
    }
    return scFilters.sortDir === 'desc' ? vb - va : va - vb;
  });

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:40px;color:var(--text-muted);">
      Ningún activo coincide con los filtros.</td></tr>`;
    return;
  }

  const U = window.riskUtils;
  tbody.innerHTML = rows.map((r) => {
    const badge = U.recommendationBadge(r.scoreObj.total);
    const scoreColor = r.scoreObj.total >= 60 ? 'var(--success)' : r.scoreObj.total >= 45 ? 'var(--warning)' : 'var(--danger)';
    const risingTag = r.chg1M > 15 ? '<span class="rising-tag">En aceleración</span>' : '';
    return `
      <tr class="screener-row" onclick="mostrarDetalleStock('${r.symbol}')">
        <td><span class="stock-emoji">${r.symbol.slice(0, 2)}</span> <strong>${r.symbol}</strong> ${risingTag}</td>
        <td class="muted-cell">${r.n || r.name}</td>
        <td class="sector-tag">${r.s || 'Unknown'}</td>
        <td>${U.fmtPrice(r.price, r.currency)}</td>
        <td style="color:${U.pctColor(r.chg1W)}">${U.fmtPct(r.chg1W)}</td>
        <td style="color:${U.pctColor(r.chg1M)}">${U.fmtPct(r.chg1M)}</td>
        <td style="color:${U.pctColor(r.chg3M)}">${U.fmtPct(r.chg3M)}</td>
        <td class="spark-cell">${U.sparkSVG(r.spark)}</td>
        <td>
          <div class="score-pill" style="background:${scoreColor}22;color:${scoreColor};border:1px solid ${scoreColor};">
            <strong>${r.scoreObj.total}</strong>/100
          </div>
          <div class="score-badge">${badge.text}</div>
        </td>
      </tr>`;
  }).join('');
}

window.aplicarFiltrosSmall = function() {
  scFilters.sortBy = document.getElementById('sc-filter-sort').value;
  scFilters.sortDir = document.getElementById('sc-filter-dir').value;
  scFilters.search = document.getElementById('sc-filter-search').value.trim();
  renderSmallcaps();
};

window.refrescarSmallcaps = function() { cargarSmallcaps(true); };

window.cargarSmallcaps = cargarSmallcaps;
window.smallcapsData = () => scData;
