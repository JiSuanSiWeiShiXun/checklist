// screens.jsx — Login, Home, ListDetail, Settings

// ── Login ─────────────────────────────────────────
const LoginScreen = ({ onLogin }) => (
  <div style={{
    height: '100%', background: C.paper,
    display: 'flex', flexDirection: 'column',
    padding: '0 32px', boxSizing: 'border-box',
  }}>
    <div style={{ flex: 1 }} />
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
      <div style={{
        width: 88, height: 88, background: C.surface,
        borderRadius: 22, boxShadow: '0 8px 24px rgba(26, 23, 20, 0.10)',
        display: 'grid', placeItems: 'center',
      }}>
        <svg width="56" height="56" viewBox="0 0 80 80">
          <rect x="6" y="6" width="68" height="68" rx="16" fill="none" stroke={C.ink} strokeWidth="2.5" />
          <path d="M22 41 L33 52 L56 28" fill="none" stroke={C.accent} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{
          fontFamily: FONT_CN, fontSize: 32, fontWeight: 700,
          color: C.ink, letterSpacing: 4, marginBottom: 8,
        }}>清单</div>
        <div style={{
          fontFamily: FONT_CN, fontSize: 14, color: C.ink2, lineHeight: 1.5,
        }}>把要做的事，列清楚。</div>
      </div>
    </div>
    <div style={{ flex: 1 }} />
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 56 }}>
      <button onClick={onLogin} style={{
        height: 48, borderRadius: 12, border: 'none',
        background: C.wechat, color: '#fff',
        fontFamily: FONT_CN, fontSize: 16, fontWeight: 500,
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        cursor: 'pointer',
      }}>
        <Icon name="wechat" size={20} strokeWidth={1.5} />
        用微信登录
      </button>
      <div style={{
        fontFamily: FONT_CN, fontSize: 12, color: C.ink3,
        textAlign: 'center', lineHeight: 1.5,
      }}>登录后可以保存你的清单到本地。</div>
    </div>
  </div>
);

// ── Home (list of lists) ──────────────────────────
const HomeScreen = ({ data, onOpen, onOpenSettings, onLongPress, onNewList, search, setSearch, activeCat, setActiveCat, scrollY, onScroll }) => {
  const lists = data.lists.filter(l => {
    if (activeCat !== 'all' && l.category !== activeCat) return false;
    if (search) {
      const q = search.toLowerCase();
      if (l.title.toLowerCase().includes(q)) return true;
      const inItems = (items) => items?.some(i => i.text.toLowerCase().includes(q));
      const inGroups = (gs) => gs?.some(g => inItems(g.items) || inGroups(g.subgroups));
      if (inItems(l.items) || inGroups(l.groups)) return true;
      return false;
    }
    return true;
  });
  const pinned = lists.filter(l => l.pinned);
  const recent = lists.filter(l => !l.pinned);

  return (
    <div onScroll={onScroll} style={{
      height: '100%', background: C.paper, overflow: 'auto',
      paddingBottom: 120,
    }}>
      <MPHeader title="清单" scrolled={scrollY > 8} trailing={
        <button onClick={onOpenSettings} style={{
          width: 32, height: 32, borderRadius: 16, border: 'none',
          background: 'transparent', display: 'grid', placeItems: 'center',
          color: C.ink2, cursor: 'pointer', marginRight: 4,
        }}>
          <Icon name="user" size={20} strokeWidth={1.8} />
        </button>
      } />
      {/* Big title that scrolls under the small header */}
      <div style={{ padding: '4px 16px 16px' }}>
        <div style={{
          fontFamily: FONT_CN, fontSize: 30, fontWeight: 600, color: C.ink,
          letterSpacing: -0.3, marginBottom: 4,
        }}>清单</div>
        <div style={{ fontFamily: FONT_CN, fontSize: 13, color: C.ink3 }}>
          {data.lists.length} 份清单 · {data.user.storage.used} MB / {data.user.storage.total} MB
        </div>
      </div>

      {/* Search */}
      <div style={{ padding: '0 16px 12px' }}>
        <SearchBar value={search} onChange={setSearch} />
      </div>

      {/* Category chips */}
      <div style={{
        display: 'flex', gap: 8, padding: '0 16px 16px',
        overflowX: 'auto', scrollbarWidth: 'none',
      }}>
        {data.categories.map(c => (
          <CategoryChip key={c.id} label={c.name} count={c.id === 'all' ? undefined : c.count}
            active={activeCat === c.id} onClick={() => setActiveCat(c.id)} />
        ))}
      </div>

      {lists.length === 0 ? (
        <EmptyState type={search ? 'search' : 'home'} />
      ) : (
        <>
          {pinned.length > 0 && (
            <Section title="置顶" items={pinned} onOpen={onOpen} onLongPress={onLongPress} pinned />
          )}
          {recent.length > 0 && (
            <Section title={pinned.length ? '最近' : '全部'} items={recent} onOpen={onOpen} onLongPress={onLongPress} />
          )}
        </>
      )}
    </div>
  );
};

const Section = ({ title, items, onOpen, onLongPress, pinned }) => (
  <div style={{ padding: '4px 16px 16px' }}>
    <div style={{
      fontFamily: FONT_CN, fontSize: 12, fontWeight: 500,
      color: C.ink3, padding: '8px 4px 8px', letterSpacing: 0.4,
      display: 'flex', alignItems: 'center', gap: 6,
    }}>
      {title}
      <span style={{ fontFamily: FONT_LATIN, opacity: 0.7 }}>· {items.length}</span>
    </div>
    <div style={{
      background: C.surface, borderRadius: 12,
      border: `1px solid ${C.hairline}`, overflow: 'hidden',
    }}>
      {items.map((l, i) => (
        <ListSummaryRow
          key={l.id}
          list={l}
          divider={i < items.length - 1}
          pinned={pinned}
          onClick={() => onOpen(l.id)}
          onMore={() => onLongPress(l)}
        />
      ))}
    </div>
  </div>
);

const ListSummaryRow = ({ list, divider, pinned, onClick, onMore }) => {
  const allItems = collectItems(list);
  const checkedCount = allItems.filter(i => i.checked).length;
  const totalCount = allItems.length;
  const subtitle = totalCount === 0
    ? '空清单'
    : `${totalCount} 项 · ${checkedCount} 已勾选`;
  return (
    <div onClick={onClick} style={{
      minHeight: 64, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12,
      borderBottom: divider ? `1px solid ${C.hairline}` : 'none',
      cursor: 'pointer',
    }}>
      <div style={{
        width: 36, height: 36, borderRadius: 9, flexShrink: 0,
        background: pinned ? C.accentSoft : C.paperDeep,
        color: pinned ? C.accent : C.ink2,
        display: 'grid', placeItems: 'center',
      }}>
        <Icon name={list.groups ? 'package' : 'basket'} size={18} strokeWidth={1.6} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontFamily: FONT_CN, fontSize: 16, fontWeight: 500, color: C.ink,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>{list.title}</div>
        <div style={{
          fontFamily: FONT_CN, fontSize: 12, color: C.ink3, marginTop: 2,
          display: 'flex', alignItems: 'center', gap: 6,
        }}>
          <span>{subtitle}</span>
          <span style={{ color: C.ink4 }}>·</span>
          <span>{list.updatedAt}</span>
        </div>
      </div>
      {pinned && <PinBadge />}
      <button onClick={(e) => { e.stopPropagation(); onMore(); }} style={{
        width: 32, height: 32, border: 'none', background: 'transparent',
        color: C.ink3, display: 'grid', placeItems: 'center', cursor: 'pointer',
      }}>
        <Icon name="moreH" size={18} strokeWidth={2} />
      </button>
    </div>
  );
};

const EmptyState = ({ type }) => {
  const cfg = type === 'search'
    ? { icon: 'search', title: '没找到', hint: '换个词试试。' }
    : { icon: 'basket', title: '还没有清单', hint: '点右下角加一个。' };
  return (
    <div style={{
      padding: '64px 32px', display: 'flex', flexDirection: 'column',
      alignItems: 'center', gap: 16, color: C.ink3, textAlign: 'center',
    }}>
      <div style={{ color: C.ink3 }}>
        <Icon name={cfg.icon} size={56} strokeWidth={1.2} />
      </div>
      <div style={{ fontFamily: FONT_CN, fontSize: 17, fontWeight: 500, color: C.ink2 }}>{cfg.title}</div>
      <div style={{ fontFamily: FONT_CN, fontSize: 14, color: C.ink3, lineHeight: 1.55 }}>{cfg.hint}</div>
    </div>
  );
};

const collectItems = (list) => {
  const out = [];
  const walk = (items, groups) => {
    if (items) out.push(...items);
    if (groups) groups.forEach(g => walk(g.items, g.subgroups));
  };
  walk(list.items, list.groups);
  return out;
};

// ── List Detail ───────────────────────────────────
const ListDetailScreen = ({ list, onBack, onToggle, onToggleGroup, onMore, onAddItem, scrollY, onScroll }) => {
  const allItems = collectItems(list);
  const done = allItems.filter(i => i.checked).length;
  const total = allItems.length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div onScroll={onScroll} style={{
      height: '100%', background: C.paper, overflow: 'auto',
      paddingBottom: 120, position: 'relative',
    }}>
      <MPHeader title={list.title} onBack={onBack} scrolled={scrollY > 24}
        trailing={
          <button onClick={onMore} style={{
            width: 32, height: 32, borderRadius: 16, border: 'none',
            background: 'transparent', display: 'grid', placeItems: 'center',
            color: C.ink2, cursor: 'pointer', marginRight: 4,
          }}>
            <Icon name="moreH" size={20} strokeWidth={2} />
          </button>
        } />

      {/* Title block */}
      <div style={{ padding: '4px 16px 20px' }}>
        <div style={{
          fontFamily: FONT_CN, fontSize: 26, fontWeight: 600, color: C.ink,
          letterSpacing: -0.2,
        }}>{list.title}</div>
        <div style={{
          fontFamily: FONT_CN, fontSize: 13, color: C.ink3, marginTop: 6,
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <span><span style={{ fontFamily: FONT_LATIN, color: C.accent, fontWeight: 600 }}>{done}</span> / {total}</span>
          <span style={{ color: C.ink4 }}>·</span>
          <span>{pct}% 完成</span>
        </div>
        {/* Progress hairline */}
        <div style={{
          marginTop: 12, height: 3, background: C.hairline, borderRadius: 2, overflow: 'hidden',
        }}>
          <div style={{
            width: `${pct}%`, height: '100%', background: C.accent,
            transition: 'width 320ms cubic-bezier(0.2, 0, 0, 1)',
          }} />
        </div>
      </div>

      {/* Body */}
      <div style={{ padding: '0 16px' }}>
        {list.items && (
          <div style={{
            background: C.surface, borderRadius: 12,
            border: `1px solid ${C.hairline}`, overflow: 'hidden', marginBottom: 12,
          }}>
            {list.items.map((it, i) => (
              <ItemRow key={it.id} item={it} divider={i < list.items.length - 1}
                onToggle={() => onToggle(it.id)} />
            ))}
          </div>
        )}
        {list.groups && list.groups.map(g => (
          <GroupCard key={g.id} group={g}
            onToggleItem={onToggle}
            onToggleGroup={onToggleGroup}
            depth={0} />
        ))}
      </div>

      <FAB onClick={onAddItem} />
    </div>
  );
};

const GroupCard = ({ group, onToggleItem, onToggleGroup, depth }) => {
  const allItems = collectItems(group);
  const done = allItems.filter(i => i.checked).length;
  const indent = depth * 16;
  return (
    <div style={{
      background: C.surface, borderRadius: 12,
      border: `1px solid ${C.hairline}`, overflow: 'hidden',
      marginBottom: 12, marginLeft: indent,
    }}>
      <div onClick={() => onToggleGroup(group.id)} style={{
        height: 44, padding: '0 16px', display: 'flex', alignItems: 'center', gap: 10,
        background: C.surfaceAlt,
        borderBottom: group.collapsed ? 'none' : `1px solid ${C.hairline}`,
        cursor: 'pointer',
      }}>
        <span style={{
          color: C.ink2, display: 'grid', placeItems: 'center',
          transform: group.collapsed ? 'rotate(-90deg)' : 'none',
          transition: 'transform 200ms cubic-bezier(0.2, 0, 0, 1)',
        }}>
          <Icon name="chevronDown" size={16} strokeWidth={2.4} />
        </span>
        <div style={{ fontFamily: FONT_CN, fontSize: 15, fontWeight: 600, color: C.ink }}>
          {group.title}
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ fontFamily: FONT_CN, fontSize: 12, color: C.ink3 }}>
          <span style={{ fontFamily: FONT_LATIN, color: C.accent, fontWeight: 600 }}>{done}</span>
          <span> / {allItems.length}</span>
        </div>
      </div>
      {!group.collapsed && (
        <>
          {group.items && group.items.map((it, i) => (
            <ItemRow key={it.id} item={it}
              divider={i < group.items.length - 1 || (group.subgroups && group.subgroups.length)}
              indent={16}
              onToggle={() => onToggleItem(it.id)} />
          ))}
          {group.subgroups && group.subgroups.map(sg => (
            <SubgroupBlock key={sg.id} group={sg}
              onToggleItem={onToggleItem}
              onToggleGroup={onToggleGroup} />
          ))}
        </>
      )}
    </div>
  );
};

const SubgroupBlock = ({ group, onToggleItem, onToggleGroup }) => {
  return (
    <div>
      <div onClick={() => onToggleGroup(group.id)} style={{
        height: 40, padding: '0 16px 0 32px', display: 'flex', alignItems: 'center', gap: 10,
        cursor: 'pointer',
        borderTop: `1px solid ${C.hairline}`,
      }}>
        <span style={{
          color: C.ink2, display: 'grid', placeItems: 'center',
          transform: group.collapsed ? 'rotate(-90deg)' : 'none',
          transition: 'transform 200ms',
        }}>
          <Icon name="chevronDown" size={14} strokeWidth={2.4} />
        </span>
        <div style={{ fontFamily: FONT_CN, fontSize: 14, fontWeight: 500, color: C.ink2 }}>
          {group.title}
        </div>
      </div>
      {!group.collapsed && group.items.map((it, i) => (
        <ItemRow key={it.id} item={it}
          divider={i < group.items.length - 1}
          indent={32}
          onToggle={() => onToggleItem(it.id)} />
      ))}
    </div>
  );
};

const ItemRow = ({ item, divider, indent = 0, onToggle }) => (
  <div onClick={onToggle} style={{
    height: 48, padding: `0 16px 0 ${16 + indent}px`,
    display: 'flex', alignItems: 'center', gap: 12,
    borderBottom: divider ? `1px solid ${C.hairline}` : 'none',
    cursor: 'pointer',
  }}>
    <Checkbox checked={item.checked} onToggle={onToggle} size={20} />
    <div style={{
      flex: 1, minWidth: 0, fontFamily: FONT_CN, fontSize: 15,
      color: item.checked ? C.ink3 : C.ink,
      textDecoration: item.checked ? 'line-through' : 'none',
      textDecorationColor: C.ink4,
      textDecorationThickness: '1px',
      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      transition: 'color 220ms cubic-bezier(0.2, 0, 0, 1)',
    }}>{item.text}</div>
  </div>
);

// ── Settings ──────────────────────────────────────
const SettingsScreen = ({ user, onBack, onLogout }) => (
  <div style={{ height: '100%', background: C.paper, overflow: 'auto', paddingBottom: 60 }}>
    <MPHeader title="我的" onBack={onBack} />

    <div style={{ padding: '8px 16px 24px' }}>
      <div style={{
        background: C.surface, borderRadius: 12,
        border: `1px solid ${C.hairline}`, padding: 16,
        display: 'flex', alignItems: 'center', gap: 14,
      }}>
        <Avatar name={user.nickname} size={56} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: FONT_CN, fontSize: 17, fontWeight: 600, color: C.ink }}>{user.nickname}</div>
          <div style={{ fontFamily: FONT_CN, fontSize: 12, color: C.ink3, marginTop: 2 }}>微信昵称</div>
        </div>
      </div>
    </div>

    <SettingsSection title="存储">
      <SettingsRow icon="info" label="本地存储"
        right={<span style={{ fontFamily: FONT_LATIN, fontSize: 13, color: C.ink2 }}>{user.storage.used} MB / {user.storage.total} MB</span>} />
      <SettingsRow icon="download" label="导出全部清单为 CSV" hasChevron />
      <SettingsRow icon="upload" label="从 CSV 导入" hasChevron last />
    </SettingsSection>

    <SettingsSection title="分类">
      <SettingsRow icon="tag" label="管理分类" hasChevron last />
    </SettingsSection>

    <SettingsSection title="关于">
      <SettingsRow icon="info" label="版本" right={<span style={{ fontFamily: FONT_LATIN, fontSize: 13, color: C.ink3 }}>v1.0.0</span>} last />
    </SettingsSection>

    <div style={{ padding: '24px 16px' }}>
      <button onClick={onLogout} style={{
        width: '100%', height: 48, borderRadius: 12, border: 'none',
        background: C.surface, color: C.danger,
        fontFamily: FONT_CN, fontSize: 15, fontWeight: 500,
        cursor: 'pointer', border: `1px solid ${C.hairline}`,
      }}>退出登录</button>
    </div>
  </div>
);

const SettingsSection = ({ title, children }) => (
  <div style={{ padding: '0 16px 16px' }}>
    <div style={{
      fontFamily: FONT_CN, fontSize: 12, fontWeight: 500, color: C.ink3,
      padding: '8px 4px',
    }}>{title}</div>
    <div style={{
      background: C.surface, borderRadius: 12,
      border: `1px solid ${C.hairline}`, overflow: 'hidden',
    }}>{children}</div>
  </div>
);

const SettingsRow = ({ icon, label, right, hasChevron, last }) => (
  <div style={{
    height: 52, padding: '0 16px',
    display: 'flex', alignItems: 'center', gap: 12,
    borderBottom: last ? 'none' : `1px solid ${C.hairline}`,
    cursor: hasChevron ? 'pointer' : 'default',
  }}>
    <span style={{ color: C.ink2, display: 'grid', placeItems: 'center' }}>
      <Icon name={icon} size={18} strokeWidth={1.6} />
    </span>
    <div style={{ flex: 1, fontFamily: FONT_CN, fontSize: 15, color: C.ink }}>{label}</div>
    {right}
    {hasChevron && (
      <span style={{ color: C.ink3 }}>
        <Icon name="chevronRight" size={16} strokeWidth={2} />
      </span>
    )}
  </div>
);

Object.assign(window, {
  LoginScreen, HomeScreen, ListDetailScreen, SettingsScreen,
  collectItems,
});
