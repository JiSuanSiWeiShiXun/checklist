Component({
  properties: { node: Object, tab: String, adding: Boolean, readonly: Boolean, swipeX: { type: Number, value: 0 } },
  observers: {
    swipeX(value) { if (value === 0 && this.data.swipeOpened) this.setData({ swipeOpened: false }); },
  },
  methods: {
    onTap(e) {
      const { node, tab } = this.data;
      if (this.data.swipeOpened) {
        this.setData({ swipeOpened: false });
        this.triggerEvent('swipeclose', { id: node.id });
        return;
      }
      if (this.data.readonly) {
        this.triggerEvent('hint', { id: node.id });
        return;
      }
      const action = e.currentTarget.dataset.action || (tab === 'sort' ? 'edit' : 'toggle');
      this.triggerEvent(action, { id: node.id, destinationOnly: !!e.currentTarget.dataset.destination });
    },
    onEdit() {
      if (this.data.readonly) return;
      this.triggerEvent('edit', { id: this.data.node.id });
    },
    onSwipeChange(e) {
      const x = Number(e.detail.x) || 0;
      if (x <= -40 && !this.data.swipeOpened) {
        this.setData({ swipeOpened: true });
        this.triggerEvent('swipeopen', { id: this.data.node.id });
      } else if (x > -10 && this.data.swipeOpened) {
        this.setData({ swipeOpened: false });
        this.triggerEvent('swipeclose', { id: this.data.node.id });
      }
    },
    onSwipeEnd() {
      if (!this.data.swipeOpened) this.triggerEvent('swipeclose', { id: this.data.node.id });
    },
    onSwipeDelete() { this.triggerEvent('delete', { id: this.data.node.id }); },
  },
});
