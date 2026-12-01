/**
 * Packaging invariants: the generated bundle, the manifest, locale resources and docs assets.
 * These tests fail when source and shipped bundle drift apart.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildBundle, MODULES, OUTPUT, PLUGIN_ID } from '../scripts/build-client.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8')
const pkg = JSON.parse(read('package.json'))

test('client.js is exactly what the build script generates', () => {
  assert.equal(read(OUTPUT), buildBundle())
  assert.equal(pkg.name, PLUGIN_ID, 'the loader id must match the package name')
})

test('the bundle is a single flat factory body', () => {
  const bundle = read(OUTPUT)
  assert.equal(bundle.match(/window\.__ModuleLoader__\.load\(/gu).length, 1)
  assert.match(bundle, new RegExp(`id: '${PLUGIN_ID}'`, 'u'))
  assert.match(bundle, /factory\(require\) \{/u)
  assert.match(bundle, /const React = require\('react'\);/u)
  assert.doesNotMatch(bundle, /^\s*export /mu)
  assert.doesNotMatch(bundle, /^\s*import /mu)
})

test('every bundled module exists and only imports relative modules', () => {
  for (const relative of MODULES) {
    const source = read(relative)
    for (const match of source.matchAll(/^\s*import[\s\S]*?from\s+'([^']+)'/gmu)) {
      assert.ok(match[1].startsWith('./'), `${relative} imports a bare specifier: ${match[1]}`)
    }
  }
})

test('manifest declares the bundle patch and a web client platform', () => {
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.ok(fs.existsSync(path.join(ROOT, pkg.dsh.bundle.patch)))

  const patch = read('cordis.patch.yml')
  assert.match(patch, /id: next-step-suggestion/u)
  assert.match(patch, new RegExp(`name: '${pkg.name}'`, 'u'))
})

test('every path in package.json exports and files exists', () => {
  const resolveExport = target => {
    if (!target.includes('*')) return [target]
    return fs.readdirSync(path.join(ROOT, 'locale')).map(name => target.replace('*', name.replace(/\.json$/u, '')))
  }
  for (const [key, target] of Object.entries(pkg.exports)) {
    for (const candidate of resolveExport(target)) {
      assert.ok(fs.existsSync(path.join(ROOT, candidate)), `exports["${key}"] points at missing ${candidate}`)
    }
  }
  for (const entry of pkg.files) {
    if (entry.includes('*')) continue
    assert.ok(fs.existsSync(path.join(ROOT, entry)), `files entry missing: ${entry}`)
  }
})

test('locale resources declare a title, a description and an existing detail page', () => {
  for (const [file, detail] of [['locale/en.json', 'docs/DETAIL.md'], ['locale/zh.json', 'docs/DETAIL.zh.md']]) {
    const doc = JSON.parse(read(file))
    assert.equal(typeof doc.meta.title, 'string')
    assert.ok(doc.meta.title.length > 0, `${file} needs a non-empty title`)
    assert.ok(doc.meta.description.length > 0, `${file} needs a non-empty description`)
    assert.equal(doc.meta.detail, detail)
    assert.ok(fs.existsSync(path.join(ROOT, doc.meta.detail)), `${file} points at a missing detail page`)
  }
})

test('documented assets exist and README languages link to each other', () => {
  for (const relative of [
    'README.md',
    'README.zh.md',
    'LICENSE',
    'icon.svg',
    'docs/DETAIL.md',
    'docs/DETAIL.zh.md',
    'docs/preview.png',
    'docs/preview.svg',
    'docs/preview.zh.png',
    'docs/preview.zh.svg',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, relative)), `missing ${relative}`)
  }
  assert.match(read('README.md'), /\(README\.zh\.md\)/u)
  assert.match(read('README.zh.md'), /\(README\.md\)/u)
})

test('detail documents reference an existing preview image', () => {
  for (const relative of ['docs/DETAIL.md', 'docs/DETAIL.zh.md']) {
    const detail = read(relative)
    const targets = [...detail.matchAll(/!\[[^\]]*\]\(([^)]+)\)/gu)].map(match => match[1])
    assert.ok(targets.length > 0, `${relative} must embed a preview image`)
    for (const target of targets) {
      assert.ok(fs.existsSync(path.join(ROOT, 'docs', target)), `${relative} references missing ${target}`)
    }
  }
})
