/**
 * dsh-mermaid-studio — Host half.
 *
 * Carrier only: dsh bundle composition requires a main entry that mounts as a
 * plain Cordis plugin. Every feature lives in the browser half (`./client`).
 *
 * The one job here is delivering config to the renderer. The static client
 * module contract is `factory(require) -> exports`; there is no `host.call`
 * back-channel (verified: 0 hits in the shipped dsh-mermaid-smooth@0.2.3
 * bundle). The only channel with evidence behind it is the web server's
 * index-inject hook, so config rides that. When the hook is absent the
 * renderer reports `config.missing` instead of pretending it read a value.
 */
export const name = 'dsh-mermaid-studio';
export const inject = [];

const CONFIG_GLOBAL = '__DSH_MMS_CONFIG__';
const LOGGER_NAME = 'dsh-mermaid-studio';

/** Defaults must match src/client/config.js — the client compares against them. */
const DEFAULTS = { cacheEnabled: true };

function normalizeConfig(config) {
  const value = config && typeof config === 'object' ? config : {};
  const fields = ['theme', 'autoColors', 'autoVertical', 'cardHeight', 'fontSize', 'highlight',
    'minimap', 'doubleClick', 'repair', 'downloadFormat', 'pngScale', 'pngBackground',
    'performance', 'prerender', 'cacheEnabled', 'cacheMB'];
  const explicit = fields.filter((key) => Object.hasOwn(value, key) &&
    ['string', 'boolean', 'number'].includes(typeof value[key]));
  return {
    ...Object.fromEntries(explicit.map((key) => [key, value[key]])),
    explicit,
    cacheEnabled: value.cacheEnabled === undefined ? DEFAULTS.cacheEnabled : value.cacheEnabled === true,
    pngEnabled: value.pngEnabled === true,
    imageClipboardEnabled: value.imageClipboardEnabled === true,
    performanceDiagnostics: value.performanceDiagnostics === true,
    visibilityScheduling: value.visibilityScheduling === true,
    costObservation: typeof value.costObservation === 'boolean' ? value.costObservation : value.performanceDiagnostics === true
  };
}

function describeError(error) {
  if (error && typeof error === 'object' && error.stack) return String(error.stack);
  return String(error);
}

/**
 * Host-side mirror of the browser logger facade: prefer DSH's Cordis logger,
 * fall back to the console only when the service is absent or throws.
 */
function createHostLogger(ctx) {
  let cordis = null;
  try {
    if (ctx && ctx.logger) {
      cordis = typeof ctx.logger === 'function' ? ctx.logger(LOGGER_NAME) : ctx.logger;
    }
  } catch (error) {
    cordis = null;
  }

  function emit(level, message) {
    const line = '[mms] ' + message;
    try {
      if (cordis && typeof cordis[level] === 'function') {
        // `%s` keeps percent signs in paths and error text literal.
        cordis[level]('%s', line);
        return;
      }
    } catch (error) {
      /* fall through to the console */
    }
    const sink = typeof console !== 'undefined' ? console : null;
    const method = sink && (sink[level] || (level === 'debug' ? sink.log : null));
    if (typeof method === 'function') method.call(sink, line);
  }

  return {
    debug: (message) => emit('debug', message),
    info: (message) => emit('info', message),
    warn: (message) => emit('warn', message),
    error: (message) => emit('error', message)
  };
}

export function apply(ctx, config) {
  const value = normalizeConfig(config);
  const log = createHostLogger(ctx);
  let injected = false;

  try {
    if (typeof ctx.on === 'function') {
      ctx.on('webserver/index-inject', (target) => {
        try {
          target.push({ kind: 'global', name: CONFIG_GLOBAL, value });
          injected = true;
          log.debug('index-inject queued (' + CONFIG_GLOBAL + ')');
        } catch (error) {
          log.error('index-inject push failed: ' + describeError(error));
        }
      });
    }
  } catch (error) {
    log.warn('webserver/index-inject unavailable: ' + describeError(error));
  }

  // Nothing to tear down beyond the listener the host drops with the plugin.
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {}, 'dsh-mermaid-studio: carrier');
  }

  if (!injected) {
    // Not fatal: the client falls back to localStorage-only config and says so
    // through __mmsStats.config.source. This line exists so the fallback is
    // observable from the host log too.
    log.info('config injection pending (no index render yet)');
  }
}
