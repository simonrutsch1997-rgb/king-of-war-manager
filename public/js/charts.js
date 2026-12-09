import { t as tr, locale } from "./i18n.js";
/**
 * Chart.js wrappers. Colors come from CSS tokens so charts follow the theme;
 * every chart created here is destroyed when the route changes.
 */

// One record per canvas. New data supersedes pending work; detached canvases
// are removed before another chart is drawn or a route is left.
const records = new Map();
let frame = null;

export const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function applyDefaults() {
    const C = window.Chart;
    C.defaults.locale = locale;
    C.defaults.font.family = "'Inter', system-ui, sans-serif";
    C.defaults.font.size = 12;
    C.defaults.color = cssVar('--muted');
    C.defaults.borderColor = cssVar('--chart-grid');
    C.defaults.maintainAspectRatio = false;
    C.defaults.animation = false;
    C.defaults.plugins.legend.display = false;
    Object.assign(C.defaults.plugins.tooltip, {
        backgroundColor: cssVar('--surface-3'), borderColor: cssVar('--line-strong'), borderWidth: 1,
        titleColor: cssVar('--text'), bodyColor: cssVar('--text-2'), padding: 10, cornerRadius: 8, boxPadding: 4
    });
    C.defaults.interaction = { mode: 'index', intersect: false };
}

// Same pinned, integrity-checked file as index.html. Served by our Worker,
// independent of third-party CDN availability. Keep the retry script local too.
const CHART_JS = ['vendor/chart-4.4.1.umd.min.js', 'sha384-bs/nf9FbdNouRbMiFcrcZfLXYPKiPaGVGplVbv7dLGECccEXDW+S3zjqSKR5ZEaD'];
let loading = null;
function loadScript() {
    return new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.integrity = CHART_JS[1];
        s.src = CHART_JS[0];
        let timer;
        const finish = error => {
            clearTimeout(timer);
            s.onload = s.onerror = null;
            if (error) { s.remove(); reject(error); }
            else resolve(window.Chart);
        };
        s.onload = () => finish(window.Chart ? null : new Error('Chart.js missing'));
        s.onerror = () => finish(new Error('Could not load Chart.js'));
        timer = setTimeout(() => finish(new Error('Chart.js load timeout')), 10000);
        document.head.appendChild(s);
    });
}
function chartLib() {
    if (window.Chart) return Promise.resolve(window.Chart);
    if (!loading) loading = loadScript().catch(() => window.Chart || loadScript()).finally(() => { loading = null; });
    return loading;
}

function removeNotice(record) {
    record.notice?.remove();
    record.notice = null;
}
function stopWaiting(record) {
    record.observer?.disconnect();
    record.observer = null;
}
function dispose(record) {
    stopWaiting(record);
    removeNotice(record);
    record.instance?.destroy();
    record.instance = null;
}
function prune() {
    for (const [canvas, record] of records) {
        if (!canvas.isConnected) { dispose(record); records.delete(canvas); }
    }
}
function current(canvas, record, version) {
    return canvas.isConnected && records.get(canvas) === record && record.version === version;
}
function notice(canvas, record, version, error) {
    if (!current(canvas, record, version)) return;
    console.error(error);
    removeNotice(record);
    const msg = document.createElement('div');
    msg.className = 'chart-load-notice';
    msg.setAttribute('role','status');
    const text = document.createElement('p');
    text.className = 'note';
    text.textContent = tr('Chart could not load.');
    const retry = document.createElement('button');
    retry.type = 'button'; retry.className = 'btn';
    retry.textContent = tr('Retry chart');
    retry.addEventListener('click', () => chart(canvas, record.config));
    msg.append(text,retry);
    canvas.parentElement.append(msg);
    record.notice = msg;
}
function draw(canvas, record, version) {
    if (!current(canvas,record,version)) return;
    if (!canvas.parentElement?.clientWidth || !canvas.parentElement.clientHeight) {
        // A tab may still be hidden or have a zero-sized layout. Observe its
        // container instead of locking in a zero-sized chart.
        if (!record.observer && typeof ResizeObserver !== 'undefined') {
            record.observer = new ResizeObserver(() => {
                if (current(canvas,record,version) && canvas.parentElement?.clientWidth && canvas.parentElement.clientHeight) {
                    stopWaiting(record);
                    record.pending = true;
                    schedule();
                }
            });
            record.observer.observe(canvas.parentElement);
        }
        return;
    }
    stopWaiting(record);
    if (!window.Chart) {
        chartLib().then(() => {
            if (current(canvas,record,version)) { record.pending = true; schedule(); }
        }).catch(error => notice(canvas,record,version,error));
        return;
    }
    try {
        applyDefaults();
        const previous = window.Chart.getChart(canvas);
        if (previous) previous.destroy();
        record.instance = null;
        record.instance = new window.Chart(canvas, record.config);
        // Ensure charts are fully painted before a rapid route change and
        // avoid restarting animations for every incoming player-data update.
        record.instance.resize();
        removeNotice(record);
    } catch (error) {
        window.Chart.getChart(canvas)?.destroy();
        record.instance = null;
        notice(canvas,record,version,error);
    }
}
function schedule() {
    if (frame !== null) return;
    frame = requestAnimationFrame(() => {
        frame = null;
        prune();
        for (const [canvas, record] of records) {
            if (!record.pending) continue;
            record.pending = false;
            draw(canvas,record,record.version);
        }
    });
}

/** Queue the latest chart for a connected canvas; never replace the canvas on error. */
export function chart(canvas, config) {
    if (!canvas?.isConnected) return;
    prune();
    let record = records.get(canvas);
    if (!record) { record = {version:0, instance:null, observer:null, notice:null}; records.set(canvas,record); }
    stopWaiting(record);
    removeNotice(record);
    record.config = config;
    record.version++;
    record.pending = true;
    schedule();
}

/** Invalidate pending draws when a filter produces no data. */
export function clearChart(canvas) {
    const record = records.get(canvas);
    if (record) { records.delete(canvas); dispose(record); }
}

/** Cancel every pending render and release existing Chart.js instances. */
export function destroyCharts() {
    if (frame !== null) { cancelAnimationFrame(frame); frame = null; }
    for (const record of records.values()) dispose(record);
    records.clear();
}

export function lineConfig(labels, data, { color = cssVar('--series-1'), label = '', yMin, yMax, yFormat, tooltipTitle } = {}) {
    return {
        type: 'line',
        data: { labels, datasets: [{ label, data, borderColor: color, borderWidth: 2, backgroundColor: color + '22', fill: true, tension: 0.25, pointRadius: data.length > 40 ? 0 : 3, pointHoverRadius: 5, pointBackgroundColor: color }] },
        options: {
            scales: {
                x: { grid: { display: false }, ticks: { maxTicksLimit: 8, maxRotation: 0 } },
                y: { min: yMin, max: yMax, suggestedMin: yMin, ticks: { precision: 0, callback: yFormat } }
            },
            plugins: { tooltip: { callbacks: { title: tooltipTitle } } }
        }
    };
}
