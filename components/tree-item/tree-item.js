const swipe = require('../../utils/swipe');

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
      this._gesture = touch && swipe.start(touch, this.data.swipeX);
    },
    onSwipeMove(e) {
      const gesture = this._gesture;
      const movement = swipe.move(gesture, e.touches[0]);
      if (!movement) return;
      if (movement.direction === 'vertical') {
        if (movement.scrolling) this.setData({ dragging: false });
        if (movement.scrolling || this.data.swipeX) this.triggerEvent('swipeclose', { id: this.data.node.id });
        return;
      }
      if (movement.started && !gesture.startX) this.triggerEvent('swipeclose', { id: this.data.node.id });
      if (!this.data.dragging || this.data.dragX !== movement.dragX) {
        this.setData({ dragging: true, dragX: movement.dragX });
      }
    },
    onSwipeEnd(e) {
      const gesture = this._gesture;
      this._gesture = null;
      const touch = e && e.changedTouches && e.changedTouches[0];
      const open = swipe.end(gesture, touch);
      if (open === null) return;
      this.setData({ dragging: false });
      this.triggerEvent(open ? 'swipeopen' : 'swipeclose', { id: this.data.node.id });
    },
    onSwipeCancel() { this._gesture = null; this.setData({ dragging: false }); },
    onSwipeDelete() { this.triggerEvent('delete', { id: this.data.node.id }); },
  },
});
