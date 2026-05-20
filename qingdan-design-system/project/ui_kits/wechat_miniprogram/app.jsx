// app.jsx — top-level state, screen routing, action sheet wiring

const { useState, useMemo, useCallback } = React;

const App = () => {
  const [data, setData] = useState(() => JSON.parse(JSON.stringify(window.QD_SAMPLE_DATA)));
  const [route, setRoute] = useState('home'); // login | home | list | settings
  const [openListId, setOpenListId] = useState(null);
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState('all');
  const [scrollY, setScrollY] = useState(0);
  const [actionSheet, setActionSheet] = useState(null); // { kind, list }
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1600);
  }, []);

  const onScroll = useCallback((e) => setScrollY(e.target.scrollTop), []);

  // ── mutations ──
  const toggleItem = useCallback((listId, itemId) => {
    setData(d => {
      const next = { ...d, lists: d.lists.map(l => l.id !== listId ? l : mapListItems(l, it => it.id === itemId ? { ...it, checked: !it.checked } : it)) };
      return next;
    });
  }, []);

  const toggleGroup = useCallback((listId, groupId) => {
    setData(d => ({
      ...d,
      lists: d.lists.map(l => l.id !== listId ? l : mapListGroups(l, g => g.id === groupId ? { ...g, collapsed: !g.collapsed } : g)),
    }));
  }, []);

  const togglePin = useCallback((listId) => {
    setData(d => ({
      ...d,
      lists: d.lists.map(l => l.id === listId ? { ...l, pinned: !l.pinned } : l),
    }));
  }, []);

  const deleteList = useCallback((listId) => {
    setData(d => ({ ...d, lists: d.lists.filter(l => l.id !== listId) }));
    if (openListId === listId) {
      setOpenListId(null);
      setRoute('home');
    }
    showToast('已删除');
  }, [openListId, showToast]);

  const newList = useCallback(() => {
    const id = 'l' + Math.random().toString(36).slice(2, 6);
    const list = {
      id, title: '新清单', category: 'default',
      pinned: false, updatedAt: '刚刚',
      items: [],
    };
    setData(d => ({ ...d, lists: [list, ...d.lists] }));
    setOpenListId(id);
    setRoute('list');
  }, []);

  const addItem = useCallback((listId) => {
    const id = 'i' + Math.random().toString(36).slice(2, 6);
    const samples = ['牛奶 · 一盒', '电池 · 5 号 4 节', '清洁布', '挂钩 · 2 个'];
    const text = samples[Math.floor(Math.random() * samples.length)];
    setData(d => ({
      ...d,
      lists: d.lists.map(l => l.id !== listId ? l : { ...l, items: [...(l.items || []), { id, text, checked: false }] }),
    }));
    showToast('已添加到清单');
  }, [showToast]);

  // ── action sheet ──
  const openListMenu = (list) => setActionSheet({ kind: 'list', list });

  const listActions = (list) => list ? [
    { icon: 'pin', label: list.pinned ? '取消置顶' : '置顶', onClick: () => togglePin(list.id) },
    { icon: 'tag', label: '移动分类', onClick: () => showToast('移动到「默认」') },
    { icon: 'edit', label: '重命名', onClick: () => showToast('重命名') },
    { icon: 'download', label: '导出为 CSV', onClick: () => showToast('已保存到手机') },
    { icon: 'trash', label: '删除清单', danger: true, onClick: () => deleteList(list.id) },
  ] : [];

  const openList = useMemo(() => data.lists.find(l => l.id === openListId), [data.lists, openListId]);

  // ── render ──
  const screen = (() => {
    if (route === 'login') return <LoginScreen onLogin={() => setRoute('home')} />;
    if (route === 'settings') return <SettingsScreen user={data.user} onBack={() => setRoute('home')} onLogout={() => setRoute('login')} />;
    if (route === 'list' && openList) {
      return (
        <ListDetailScreen
          list={openList}
          scrollY={scrollY}
          onScroll={onScroll}
          onBack={() => { setRoute('home'); setScrollY(0); }}
          onToggle={(itemId) => toggleItem(openList.id, itemId)}
          onToggleGroup={(groupId) => toggleGroup(openList.id, groupId)}
          onMore={() => openListMenu(openList)}
          onAddItem={() => addItem(openList.id)}
        />
      );
    }
    return (
      <HomeScreen
        data={data}
        scrollY={scrollY}
        onScroll={onScroll}
        search={search} setSearch={setSearch}
        activeCat={activeCat} setActiveCat={setActiveCat}
        onOpen={(id) => { setOpenListId(id); setRoute('list'); setScrollY(0); }}
        onOpenSettings={() => setRoute('settings')}
        onLongPress={openListMenu}
        onNewList={newList}
      />
    );
  })();

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {screen}
      {/* Home FAB only on home screen */}
      {route === 'home' && <FAB onClick={newList} />}
      <ActionSheet
        open={!!actionSheet}
        onClose={() => setActionSheet(null)}
        title={actionSheet?.list?.title}
        actions={listActions(actionSheet?.list)}
      />
      <Toast message={toast} visible={!!toast} />
    </div>
  );
};

// ── helpers ──
function mapListItems(list, fn) {
  const next = { ...list };
  if (list.items) next.items = list.items.map(fn);
  if (list.groups) next.groups = list.groups.map(g => mapGroupItems(g, fn));
  return next;
}
function mapGroupItems(group, fn) {
  const next = { ...group };
  if (group.items) next.items = group.items.map(fn);
  if (group.subgroups) next.subgroups = group.subgroups.map(g => mapGroupItems(g, fn));
  return next;
}
function mapListGroups(list, fn) {
  if (!list.groups) return list;
  return { ...list, groups: list.groups.map(g => mapGroupRecursive(g, fn)) };
}
function mapGroupRecursive(group, fn) {
  const updated = fn(group);
  if (updated.subgroups) updated.subgroups = updated.subgroups.map(g => mapGroupRecursive(g, fn));
  return updated;
}

// Mount
const root = ReactDOM.createRoot(document.getElementById('phone-content'));
root.render(<App />);
