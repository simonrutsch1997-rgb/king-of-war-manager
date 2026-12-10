import test from 'node:test';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('all frontend JavaScript modules parse before deployment', () => {
    const root = new URL('../public/', import.meta.url);
    for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
        if (!file.isFile() || !file.name.endsWith('.js')) continue;
        const path = join(file.parentPath, file.name);
        const result = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' });
        if (result.status !== 0) throw new Error(result.stderr || String(result.error));
    }
});
