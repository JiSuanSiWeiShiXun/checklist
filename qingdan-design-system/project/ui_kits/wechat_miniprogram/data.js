// data.js — sample lists for the prototype
window.QD_SAMPLE_DATA = {
  user: {
    nickname: '林小满',
    avatar: null, // null → use letter fallback
    storage: { used: 3.2, total: 10 }, // MB
  },
  categories: [
    { id: 'all', name: '全部', count: 8 },
    { id: 'default', name: '默认', count: 3 },
    { id: 'shop', name: '买菜', count: 2 },
    { id: 'move', name: '搬家', count: 2 },
    { id: 'work', name: '工作', count: 1 },
  ],
  lists: [
    {
      id: 'l1',
      title: '本周买菜',
      category: 'shop',
      pinned: true,
      updatedAt: '3 分钟前',
      items: [
        { id: 'i1', text: '番茄 · 2 个', checked: false },
        { id: 'i2', text: '小葱 · 一把', checked: true },
        { id: 'i3', text: '鸡蛋 · 一盒', checked: false },
        { id: 'i4', text: '酱油 · 海天生抽', checked: true },
        { id: 'i5', text: '面条 · 龙须面', checked: false },
        { id: 'i6', text: '苹果 · 红富士 5 个', checked: false },
      ],
    },
    {
      id: 'l2',
      title: '搬家清点',
      category: 'move',
      pinned: true,
      updatedAt: '昨天',
      groups: [
        {
          id: 'g1',
          title: '客厅',
          collapsed: false,
          items: [
            { id: 'i10', text: '电视机 · 65 寸', checked: false },
            { id: 'i11', text: '音响', checked: true },
            { id: 'i12', text: '沙发', checked: false },
            { id: 'i13', text: '茶几', checked: true },
          ],
          subgroups: [
            {
              id: 'sg1',
              title: '家电',
              collapsed: false,
              items: [
                { id: 'i14', text: '空气净化器', checked: false },
                { id: 'i15', text: '加湿器', checked: true },
              ],
            },
          ],
        },
        {
          id: 'g2',
          title: '卧室',
          collapsed: true,
          items: [
            { id: 'i20', text: '床 · 1.8m', checked: false },
            { id: 'i21', text: '床垫', checked: false },
            { id: 'i22', text: '衣柜 · 4 门', checked: false },
          ],
        },
        {
          id: 'g3',
          title: '厨房',
          collapsed: true,
          items: [
            { id: 'i30', text: '冰箱', checked: false },
            { id: 'i31', text: '微波炉', checked: false },
          ],
        },
      ],
    },
    { id: 'l3', title: '装修材料', category: 'move', pinned: false, updatedAt: '2 天前',
      items: [
        { id: 'i40', text: '地板 · 实木', checked: true },
        { id: 'i41', text: '乳胶漆', checked: false },
        { id: 'i42', text: '门把手 · 黑色 4 个', checked: false },
      ],
    },
    { id: 'l4', title: '周末菜场', category: 'shop', pinned: false, updatedAt: '上周五',
      items: [
        { id: 'i50', text: '排骨 · 半斤', checked: false },
        { id: 'i51', text: '玉米 · 2 根', checked: false },
      ],
    },
    { id: 'l5', title: '日常采买', category: 'default', pinned: false, updatedAt: '上周三',
      items: [
        { id: 'i60', text: '抽纸', checked: false },
        { id: 'i61', text: '洗洁精', checked: false },
        { id: 'i62', text: '垃圾袋', checked: true },
      ],
    },
    { id: 'l6', title: '出差行李', category: 'work', pinned: false, updatedAt: '上周一',
      items: [
        { id: 'i70', text: '充电器', checked: true },
        { id: 'i71', text: '工牌', checked: true },
        { id: 'i72', text: '换洗衣物', checked: true },
        { id: 'i73', text: '雨伞', checked: false },
      ],
    },
    { id: 'l7', title: '读书笔记 · 想买的书', category: 'default', pinned: false, updatedAt: '4 月 28 日',
      items: [
        { id: 'i80', text: '《纳米鼠》', checked: false },
      ],
    },
    { id: 'l8', title: '想看的电影', category: 'default', pinned: false, updatedAt: '4 月 12 日',
      items: [],
    },
  ],
};
