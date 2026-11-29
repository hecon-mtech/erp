import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-node';
import tailwindcss from '@tailwindcss/vite';

// db() applies these files when opening a connection. Reopen the same facility
// after schema edits, including during a long-running meal demo.
const reloadFacilitySchema: Plugin = {
  name: 'reload-facility-schema',
  configureServer(server) {
    const files = ['template.sql', 'training-templates.sql'].map(name =>
      resolve(server.config.root, 'database', name)
    );
    server.watcher.add(files);
    server.watcher.on('change', file => {
      if (files.includes(resolve(file))) void server.restart();
    });
  }
};

export default defineConfig({ plugins: [reloadFacilitySchema, tailwindcss(), sveltekit({ adapter: adapter() })] });
