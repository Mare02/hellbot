import { Anchor } from '@mantine/core';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import dashboardPages from '../../src/data/dashboardPages.json';

const LINK = /\[([^\]\n]+)\]\((\/[^\s)]*)\)/g;
const HIGHLIGHT_MS = 2500;

// Returns the page for a path inside the dashboard, or null when the page or its tab does not
// exist. A path such as //example.com leaves the dashboard.
export function findPage(path) {
  const { origin, pathname, searchParams } = new URL(path, window.location.origin);
  if (origin !== window.location.origin) return null;
  const entry = Object.entries(dashboardPages).find(([, { slug }]) => `/${slug}` === pathname);
  if (!entry) return null;
  const [key, { tabs = {} }] = entry;
  const tab = searchParams.get('tab');
  return tab === null || Object.hasOwn(tabs, tab) ? key : null;
}

function isDashboardLink(path) {
  try {
    return Boolean(findPage(path));
  } catch {
    return false;
  }
}

// Makes only links to dashboard pages clickable. A path to no page is shown as its label.
export function TextWithLinks({ children, onOpen }) {
  const parts = [];
  let end = 0;
  for (const match of children.matchAll(LINK)) {
    const [source, label, path] = match;
    parts.push(children.slice(end, match.index));
    end = match.index + source.length;
    if (!isDashboardLink(path)) {
      parts.push(label);
      continue;
    }
    parts.push(
      <Anchor
        key={match.index}
        href={path}
        inherit
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey) return;
          event.preventDefault();
          onOpen(path);
        }}
      >
        {label}
      </Anchor>
    );
  }
  return [...parts, children.slice(end)];
}

function showSetting(setting) {
  const name = setting.startsWith('ai.tools.') ? 'ai.tools' : setting;
  const target = document.querySelector(`[data-setting="${CSS.escape(name)}"]`);
  if (!target) return;
  target.scrollIntoView({ block: target.offsetHeight > window.innerHeight ? 'start' : 'center' });
  // On touch devices focusing a field would open the keyboard.
  if (!window.matchMedia('(pointer: coarse)').matches) {
    target.querySelector('input, textarea, button')?.focus({ preventScroll: true });
  }
  target.animate(
    [
      { outline: '2px solid var(--mantine-primary-color-filled)', outlineOffset: '6px' },
      { outline: '2px solid transparent', outlineOffset: '6px' },
    ],
    { duration: HIGHLIGHT_MS, easing: 'ease-in' }
  );
}

// Reads a parameter that a link used to point at something on the page. It is removed from the
// address after use, so that the same link works again and a reload does not repeat it.
export function useLinkTarget(name, isReady, onReady) {
  const [searchParams, setSearchParams] = useSearchParams();
  const target = isReady ? searchParams.get(name) : null;
  useEffect(() => {
    if (!target) return;
    onReady(target);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(name);
        return next;
      },
      { replace: true }
    );
    // Only a new target should run this, not a new callback.
  }, [target]);
  return target;
}

export const useSettingLink = (isReady) => useLinkTarget('focus', isReady, showSetting);
