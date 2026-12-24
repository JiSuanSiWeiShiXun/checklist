Component({
  properties: { node: Object, tab: String, adding: Boolean, readonly: Boolean },
  methods: {
    onTap(e) {
      const { node, tab } = this.data;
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
  },
});
