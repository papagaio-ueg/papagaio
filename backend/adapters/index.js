const env = require('../config/env');
const publicApisAdapter = require('./publicApisAdapter');
const gaioApiAdapter = require('./gaioApiAdapter');

const ADAPTERS = {
  public: publicApisAdapter,
  gaio: gaioApiAdapter
};

function getActiveAdapter(overrideName) {
  const key = (overrideName || env.DATA_PROVIDER || 'public').toLowerCase();
  return ADAPTERS[key] || publicApisAdapter;
}

function listAvailableAdapters() {
  return Object.values(ADAPTERS).map((adapter) => ({
    name: adapter.name,
    description: adapter.description,
    active: adapter.name === env.DATA_PROVIDER
  }));
}

module.exports = { getActiveAdapter, listAvailableAdapters };
