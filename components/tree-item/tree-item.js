Component({
  properties: { node: Object, tab: String, adding: Boolean, readonly: Boolean, swipeX: { type: Number, value: 0 } },
  data: { dragging: false, dragX: 0 },
  observers: {
    swipeX() { if (this.data.dragging) this.setData({ dragging: false }); },
  },
  methods: {
    onTap(e) {
      const { node, tab } = this.data;
      if (this.data.swipeX) {
        this.triggerEvent('swipeclose', { id: node.id });
        return;
      }
      if (this.data.readonly) {
        this.triggerEvent('hint', { id: node.id });
        return;
      }
      if (!tab) this.triggerEvent('swipeclose', { id: node.id });
      const action = e.currentTarget.dataset.action || (tab === 'sort' ? 'edit' : 'toggle');
      this.triggerEvent(action, { id: node.id, destinationOnly: !!e.currentTarget.dataset.destination });
    },
    onEdit() {
      if (this.data.readonly) return;
      if (!this.data.tab) this.triggerEvent('swipeclose', { id: this.data.node.id });
      this.triggerEvent('edit', { id: this.data.node.id });
    },
    onSwipeStart(e) {
      const touch = e.touches[0];
      this._gesture = { x: touch.clientX, y: touch.clientY, startX: this.data.swipeX };
    },
    onSwipeMove(e) {
      const gesture = this._gesture;
      if (!gesture || gesture.direction === 'vertical') return;
      const touch = e.touches[0];
      const dx = touch.clientX - gesture.x, dy = touch.clientY - gesture.y;
      if (Math.abs(dy) >= 12 && Math.abs(dx) <= Math.abs(dy) * 1.5) {
        gesture.direction = 'vertical';
        this.setData({ dragging: false });
        this.triggerEvent('swipeclose', { id: this.data.node.id });
        return;
      }
      if (!gesture.direction) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return;
        gesture.direction = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'horizontal' : 'vertical';
        if (gesture.direction === 'vertical') {
          if (this.data.swipeX) this.triggerEvent('swipeclose', { id: this.data.node.id });
          return;
        }
        if (!gesture.startX) this.triggerEvent('swipeclose', { id: this.data.node.id });
      }
      gesture.dragX = Math.max(-80, Math.min(0, gesture.startX + dx));
      const now = Date.now();
      if (!gesture.lastUpdate || now - gesture.lastUpdate >= 32) {
        gesture.lastUpdate = now;
        if (!this.data.dragging || this.data.dragX !== gesture.dragX) {
          this.setData({ dragging: true, dragX: gesture.dragX });
        }
      }
    },
    onSwipeEnd(e) {
      const gesture = this._gesture;
      this._gesture = null;
      if (!gesture || gesture.direction !== 'horizontal') return;
      const touch = e && e.changedTouches && e.changedTouches[0];
      const horizontal = !touch || Math.abs(touch.clientX - gesture.x) > Math.abs(touch.clientY - gesture.y) * 1.5;
      const dragX = touch ? gesture.startX + touch.clientX - gesture.x : gesture.dragX;
      const open = horizontal && dragX <= -40;
      this.setData({ dragging: false });
      this.triggerEvent(open ? 'swipeopen' : 'swipeclose', { id: this.data.node.id });
    },
    onSwipeCancel() { this._gesture = null; this.setData({ dragging: false }); },
    onSwipeDelete() { this.triggerEvent('delete', { id: this.data.node.id }); },
  },
});
