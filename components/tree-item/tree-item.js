Component({
  properties: { node: Object, tab: String, adding: Boolean },
  methods: {
    onTap(e) {
      const { node, tab } = this.data;
      const action = e.currentTarget.dataset.action || (tab === 'sort' ? 'edit' : 'toggle');
      this.triggerEvent(action, { id: node.id, destinationOnly: !!e.currentTarget.dataset.destination });
    },
    onEdit() {
      this.triggerEvent('edit', { id: this.data.node.id });
    },
  },
});
