const SERVICES = [
  {
    name: 'Capsa API',
    incidents: {
      19: {
        title: 'Elevated latency on SDUI publish',
        status: 'degraded',
        minutes: 14,
        updates: [
          { time: '14:02', label: 'Investigating', note: 'p95 latency rose.' },
          { time: '14:16', label: 'Resolved', note: 'Traffic stabilized.' },
        ],
      },
    },
  },
  { name: 'SDUI Engine', incidents: {} },
  { name: 'Offline Vault Sync', incidents: {} },
];

export async function statusRoutes(app) {
  app.get('/api/status', async () => ({
    ok: true,
    days: 90,
    services: SERVICES,
  }));

  app.get('/status', async (_req, reply) => {
    reply.type('text/html; charset=utf-8');
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Capsa — System Status</title>
  <style>
    body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F7F7FA;font-family:system-ui,-apple-system,sans-serif;color:#141416}
    .card{width:min(580px,92vw);background:#fff;border:1px solid #ECECF2;border-radius:24px;padding:22px;box-shadow:0 8px 24px rgba(20,20,22,.05);user-select:none}
    .top{display:flex;justify-content:space-between;align-items:center;font-size:14px;font-weight:600}
    .ok{color:#16A34A;font-weight:500}.sub{margin:6px 0 16px;font-size:13px;color:#6E6E77}
    .svc{margin-top:12px}.svc-h{display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px;font-weight:600}
    .row{display:flex;height:28px;gap:2px;cursor:pointer}
    .bar{flex:1 1 0;border-radius:2px;background:#10B981;transition:opacity .15s}
    .bar.degraded{background:#F59E0B}.bar.down{background:#EF4444}
    .foot{display:flex;justify-content:space-between;font-size:11px;color:#A1A1AA;margin-top:8px}
    .log{margin-top:14px;background:#F7F7FA;border-radius:16px;padding:14px;font-size:13px;display:none}
    .log.open{display:block}
  </style>
</head>
<body>
  <div class="card">
    <div class="top"><span>Capsa System Status</span><span class="ok">● All systems operational</span></div>
    <div class="sub" id="summary">Hover a day to inspect, click to pin incident log</div>
    <div id="rows"></div>
    <div class="foot"><span>90 days ago</span><span>Today</span></div>
    <div class="log" id="log"></div>
  </div>
  <script>
    const services = ${JSON.stringify(SERVICES)};
    const days = 90, MAGNIFY = 5, SPREAD = 2.4;
    const rowsEl = document.getElementById('rows'), summaryEl = document.getElementById('summary'), logEl = document.getElementById('log');
    services.forEach((s) => {
      const wrap = document.createElement('div'); wrap.className = 'svc';
      wrap.innerHTML = '<div class="svc-h"><span>' + s.name + '</span><span>99.98%</span></div>';
      const row = document.createElement('div'); row.className = 'row';
      for (let d = 0; d < days; d++) {
        const b = document.createElement('div');
        const inc = s.incidents[d];
        b.className = 'bar' + (inc ? ' ' + inc.status : '');
        b.dataset.day = d;
        row.appendChild(b);
      }
      wrap.appendChild(row); rowsEl.appendChild(wrap);
    });
    function swell(focus) {
      document.querySelectorAll('.row').forEach(r => {
        [...r.children].forEach((b, i) => {
          const w = focus === null ? 1 : 1 + MAGNIFY * Math.exp(-(((i - focus) / SPREAD) ** 2));
          b.style.flexGrow = w.toFixed(3);
          b.style.opacity = focus === null || i === focus ? '1' : '0.6';
        });
      });
    }
    rowsEl.addEventListener('mousemove', e => {
      const d = e.target.dataset?.day; if (d === undefined) return;
      const day = Number(d); swell(day);
      const hits = services.filter(s => s.incidents[day]);
      summaryEl.textContent = hits.length ? hits.map(s => s.name + ': ' + s.incidents[day].title).join(' · ') : 'Day ' + (day + 1) + ' · No incidents';
    });
    rowsEl.addEventListener('mouseleave', () => { swell(null); summaryEl.textContent = 'Hover a day to inspect, click to pin incident log'; });
    rowsEl.addEventListener('click', e => {
      const d = e.target.dataset?.day; if (d === undefined) return;
      const day = Number(d);
      const hits = services.filter(s => s.incidents[day]);
      logEl.classList.add('open');
      logEl.innerHTML = hits.length
        ? hits.map(s => '<b>' + s.name + '</b> — ' + s.incidents[day].title + ' (' + s.incidents[day].minutes + ' min)').join('<br>')
        : 'Day ' + (day + 1) + ': All services operational.';
    });
  </script>
</body>
</html>`;
  });
}
