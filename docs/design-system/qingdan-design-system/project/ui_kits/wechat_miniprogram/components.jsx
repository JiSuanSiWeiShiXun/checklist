// components.jsx — primitives shared across screens
// Loaded after icons.jsx, before screens.jsx and app.jsx.

const C = {
  paper: '#F8F4EC',
  paperDeep: '#F0EADC',
  surface: '#FFFFFF',
  surfaceAlt: '#FAF7F1',
  ink: '#1A1714',
  ink2: '#5C544C',
  ink3: '#9A9088',
  ink4: '#C7BFB3',
  hairline: '#E8E2D5',
  hairline2: '#D9D2C2',
  accent: '#D6492A',
  accentPress: '#B83E22',
  accentSoft: '#FBE8E0',
  done: '#7A8B6E',
  doneSoft: '#EBEEDE',
  warn: '#C2862C',
  warnSoft: '#FBF1DC',
  danger: '#C0392B',
  dangerSoft: '#FBE3DF',
  info: '#3A6EA5',
  infoSoft: '#E1ECF7',
  wechat: '#07C160',
};

const FONT_CN = '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", -apple-system, sans-serif';
const FONT_LATIN = '"Inter", -apple-system, BlinkMacSystemFont, sans-serif';

// ─────────────────────────────────────────────────
// MPHeader — WeChat Mini Program top chrome
// White bar with title centered + "··· ○" capsule on right
// ─────────────────────────────────────────────────
const MPHeader = ({ title, leading, trailing, onBack, scrolled = false }) => (
  <div style={{
    height: 44, padding: '0 8px', display: 'flex', alignItems: 'center',
    background: scrolled ? 'rgba(248, 244, 236, 0.92)' : 'transparent',
    backdropFilter: scrolled ? 'blur(12px)' : 'none',
    WebkitBackdropFilter: scrolled ? 'blur(12px)' : 'none',
    borderBottom: scrolled ? `1px solid ${C.hairline}` : '1px solid transparent',
    position: 'relative',
    transition: 'background 200ms, border-color 200ms',
  }}>
    <div style={{ width: 88, display: 'flex', alignItems: 'center' }}>
      {onBack && (
        <button onClick={onBack} style={{
          width: 36, height: 36, border: 'none', background: 'transparent',
          color: C.ink, display: 'grid', placeItems: 'center', cursor: 'pointer',
        }}>
          <Icon name="chevronLeft" size={22} strokeWidth={2.2} />
        </button>
      )}
      {leading}
    </div>
    <div style={{
      position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
      display: 'grid', placeItems: 'center', pointerEvents: 'none',
    }}>
      <div style={{
        fontFamily: FONT_CN, fontSize: 16, fontWeight: 600, color: C.ink,
        maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>{title}</div>
    </div>
    <div style={{ flex: 1 }} />
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      {trailing}
      {/* WeChat MP capsule */}
      <div style={{
        height: 32, width: 87, borderRadius: 16,
        background: 'rgba(0, 0, 0, 0.05)', border: '0.5px solid rgba(0, 0, 0, 0.1)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-around',
        color: C.ink, fontSize: 18,
      }}>
        <Icon name="moreH" size={18} strokeWidth={2.2} />
        <div style={{ width: 0.5, height: 16, background: 'rgba(0,0,0,0.15)' }} />
        <Icon name="circle" size={16} strokeWidth={2} />
      </div>
    </div>
  </div>
);

// ─────────────────────────────────────────────────
// Checkbox
// ─────────────────────────────────────────────────
const Checkbox = ({ checked, onToggle, size = 22, mixed = false }) => {
  const px = size;
  const stroke = Math.max(2.5, size * 0.14);
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onToggle && onToggle(); }}
      aria-pressed={checked}
      style={{
        width: px, height: px, padding: 0, flexShrink: 0,
        borderRadius: 6,
        border: checked ? 'none' : `1.5px solid ${mixed ? C.accent : C.ink3}`,
        background: checked ? C.accent : (mixed ? C.accentSoft : 'transparent'),
        boxShadow: checked ? 'inset 0 1px 2px rgba(26, 23, 20, 0.10)' : 'none',
        display: 'grid', placeItems: 'center', cursor: 'pointer',
        transition: 'background 140ms, border-color 140ms',
      }}>
      {checked && (
        <svg width={px * 0.65} height={px * 0.65} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      )}
      {mixed && !checked && (
        <div style={{ width: px * 0.45, height: 2, background: C.accent, borderRadius: 1 }} />
      )}
    </button>
  );
};

// ─────────────────────────────────────────────────
// Pill button — primary CTA
// ─────────────────────────────────────────────────
const PrimaryButton = ({ children, onClick, disabled, fullWidth, style = {} }) => (
  <button onClick={onClick} disabled={disabled} style={{
    height: 44, padding: '0 18px', borderRadius: 12,
    fontFamily: FONT_CN, fontSize: 15, fontWeight: 500,
    color: disabled ? C.ink4 : '#fff',
    background: disabled ? C.paperDeep : C.accent,
    border: 'none', cursor: disabled ? 'not-allowed' : 'pointer',
    width: fullWidth ? '100%' : 'auto',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    ...style,
  }}>{children}</button>
);

const SecondaryButton = ({ children, onClick, style = {} }) => (
  <button onClick={onClick} style={{
    height: 44, padding: '0 18px', borderRadius: 12,
    fontFamily: FONT_CN, fontSize: 15, fontWeight: 500,
    color: C.ink, background: C.surface,
    border: `1px solid ${C.hairline}`, cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    ...style,
  }}>{children}</button>
);

// ─────────────────────────────────────────────────
// FAB — floating action button
// ─────────────────────────────────────────────────
const FAB = ({ onClick, icon = 'plus' }) => (
  <button onClick={onClick} style={{
    position: 'absolute', right: 20, bottom: 56,
    width: 56, height: 56, borderRadius: 28,
    background: C.accent, color: '#fff', border: 'none',
    display: 'grid', placeItems: 'center',
    boxShadow: '0 8px 24px rgba(214, 73, 42, 0.35), 0 2px 4px rgba(26, 23, 20, 0.08)',
    cursor: 'pointer', zIndex: 5,
  }}>
    <Icon name={icon} size={24} strokeWidth={2.2} />
  </button>
);

// ─────────────────────────────────────────────────
// Category chip
// ─────────────────────────────────────────────────
const CategoryChip = ({ label, count, active, onClick }) => (
  <button onClick={onClick} style={{
    height: 32, padding: '0 14px', borderRadius: 999,
    fontFamily: FONT_CN, fontSize: 13, fontWeight: 500,
    color: active ? C.surface : C.ink2,
    background: active ? C.ink : C.surface,
    border: active ? `1px solid ${C.ink}` : `1px solid ${C.hairline}`,
    display: 'inline-flex', alignItems: 'center', gap: 4,
    whiteSpace: 'nowrap', cursor: 'pointer', flexShrink: 0,
  }}>
    {label}
    {count !== undefined && (
      <span style={{
        fontFamily: FONT_LATIN, fontSize: 10, fontWeight: 600,
        opacity: 0.6, marginLeft: 2,
      }}>{count}</span>
    )}
  </button>
);

// ─────────────────────────────────────────────────
// Pin badge
// ─────────────────────────────────────────────────
const PinBadge = () => (
  <span style={{
    fontFamily: FONT_CN, fontSize: 11, fontWeight: 600,
    color: C.accent, background: C.accentSoft,
    padding: '3px 8px', borderRadius: 4,
    flexShrink: 0,
  }}>置顶</span>
);

// ─────────────────────────────────────────────────
// SearchBar — pill-shaped, paper-deep background
// ─────────────────────────────────────────────────
const SearchBar = ({ value, onChange, placeholder = '搜清单或项目', onFocus }) => (
  <div style={{
    height: 36, borderRadius: 999, background: C.paperDeep,
    padding: '0 14px', display: 'flex', alignItems: 'center', gap: 8,
  }}>
    <span style={{ color: C.ink3, display: 'grid', placeItems: 'center' }}>
      <Icon name="search" size={16} strokeWidth={2} />
    </span>
    <input
      value={value || ''}
      onChange={(e) => onChange && onChange(e.target.value)}
      onFocus={onFocus}
      placeholder={placeholder}
      style={{
        flex: 1, border: 'none', background: 'transparent', outline: 'none',
        fontFamily: FONT_CN, fontSize: 14, color: C.ink,
      }}
    />
    {value && (
      <button onClick={() => onChange && onChange('')} style={{
        width: 18, height: 18, borderRadius: 9, background: C.ink3,
        border: 'none', display: 'grid', placeItems: 'center', cursor: 'pointer',
      }}>
        <Icon name="x" size={12} strokeWidth={2.5} style={{ color: '#fff' }} />
      </button>
    )}
  </div>
);

// ─────────────────────────────────────────────────
// ActionSheet — bottom sheet with options
// ─────────────────────────────────────────────────
const ActionSheet = ({ open, onClose, title, actions = [] }) => {
  if (!open) return null;
  return (
    <div onClick={onClose} style={{
      position: 'absolute', inset: 0, zIndex: 100,
      background: 'rgba(26, 23, 20, 0.5)',
      display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
    }}>
      <div onClick={(e) => e.stopPropagation()} style={{
        background: C.paper, borderRadius: '16px 16px 0 0',
        padding: '8px 12px 24px', paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
      }}>
        {title && (
          <div style={{
            fontFamily: FONT_CN, fontSize: 13, color: C.ink3,
            textAlign: 'center', padding: '12px 8px',
          }}>{title}</div>
        )}
        <div style={{
          background: C.surface, borderRadius: 12, overflow: 'hidden',
          marginBottom: 8,
        }}>
          {actions.map((a, i) => (
            <button key={i} onClick={() => { a.onClick && a.onClick(); onClose && onClose(); }} style={{
              width: '100%', height: 52, border: 'none', background: 'transparent',
              borderTop: i ? `1px solid ${C.hairline}` : 'none',
              fontFamily: FONT_CN, fontSize: 16, fontWeight: 400,
              color: a.danger ? C.danger : C.ink,
              display: 'flex', alignItems: 'center', gap: 12, padding: '0 20px',
              cursor: 'pointer', textAlign: 'left',
            }}>
              {a.icon && (
                <span style={{ color: a.danger ? C.danger : C.ink2, display: 'grid', placeItems: 'center' }}>
                  <Icon name={a.icon} size={20} strokeWidth={1.8} />
                </span>
              )}
              <span style={{ flex: 1 }}>{a.label}</span>
            </button>
          ))}
        </div>
        <button onClick={onClose} style={{
          width: '100%', height: 52, border: 'none',
          background: C.surface, borderRadius: 12,
          fontFamily: FONT_CN, fontSize: 16, fontWeight: 600, color: C.ink,
          cursor: 'pointer',
        }}>取消</button>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────
// Toast — brief inline message
// ─────────────────────────────────────────────────
const Toast = ({ message, visible }) => {
  if (!visible || !message) return null;
  return (
    <div style={{
      position: 'absolute', top: '50%', left: '50%',
      transform: 'translate(-50%, -50%)',
      background: 'rgba(26, 23, 20, 0.85)', color: '#fff',
      fontFamily: FONT_CN, fontSize: 14,
      padding: '10px 18px', borderRadius: 8,
      zIndex: 200, pointerEvents: 'none',
      backdropFilter: 'blur(8px)',
    }}>{message}</div>
  );
};

// ─────────────────────────────────────────────────
// Avatar
// ─────────────────────────────────────────────────
const Avatar = ({ name, size = 40, src }) => {
  const letter = (name || '?').slice(0, 1);
  const bgs = [C.accentSoft, C.doneSoft, C.warnSoft, C.infoSoft];
  const color = [C.accent, C.done, C.warn, C.info];
  const i = (name || '').charCodeAt(0) % 4;
  if (src) return <img src={src} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover' }} />;
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: bgs[i], color: color[i],
      display: 'grid', placeItems: 'center',
      fontFamily: FONT_CN, fontSize: size * 0.45, fontWeight: 600,
      flexShrink: 0,
    }}>{letter}</div>
  );
};

Object.assign(window, {
  C, FONT_CN, FONT_LATIN,
  MPHeader, Checkbox, PrimaryButton, SecondaryButton, FAB,
  CategoryChip, PinBadge, SearchBar, ActionSheet, Toast, Avatar,
});
