Component({
  properties: {
    node: {
      type: Object,
      value: null,
    },
    depth: {
      type: Number,
      value: 0,
    },
  },

  methods: {
    onToggle() {
      const { node } = this.data;
      if (!node.children || node.children.length === 0) {
        this.triggerEvent('toggle', { id: node.id });
      }
    },

    onCollapse() {
      const { node } = this.data;
      if (node.children && node.children.length > 0) {
        this.triggerEvent('collapse', { id: node.id });
      }
    },

    onDelete() {
      const { node } = this.data;
      wx.showModal({
        title: '确认删除',
        content: `确定要删除"${node.title}"吗？`,
        success: (res) => {
          if (res.confirm) {
            this.triggerEvent('delete', { id: node.id });
          }
        },
      });
    },

    onChildToggle(e) {
      this.triggerEvent('toggle', e.detail);
    },

    onChildCollapse(e) {
      this.triggerEvent('collapse', e.detail);
    },

    onChildDelete(e) {
      this.triggerEvent('delete', e.detail);
    },
  },
});
