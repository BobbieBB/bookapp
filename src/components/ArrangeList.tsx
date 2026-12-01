// Arranging the library by hand (docs/DECISIONS.md, "Library: manual order"): hold a row's handle (≡) and drag it
// to its place; the rows in between move aside. Built on React Native's touch responder and Animated, so no new dependency and the
// same on Android, iPhone and the web. Screen readers get "Move up" / "Move down" actions on the handle instead.
import Feather from '@expo/vector-icons/Feather';
import { useRef, useState } from 'react';
import { Animated, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';

import { T } from '@/components/ui';
import { useT } from '@/i18n';
import { dropIndex, movedTo } from '@/lib/library';
import type { LibraryEntry } from '@/lib/types';
import { space, useTheme } from '@/theme';
import { StoryCover } from './StoryCover';

const GAP = space.s;

/** The held row, where it would land, and its height (the others move aside by that much). */
type Drag = { from: number; to: number; h: number };

export function ArrangeList({
  entries,
  coverUrls,
  onReorder,
  onDragging,
}: {
  entries: LibraryEntry[];
  coverUrls: Record<string, string>;
  /** The new order, story ids top to bottom. */
  onReorder: (storyIds: string[]) => void;
  /** True while a row is held: the screen stops scrolling, so the finger moves the row and not the page. */
  onDragging: (dragging: boolean) => void;
}) {
  const t = useT();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [dragY] = useState(() => new Animated.Value(0));
  const rows = useRef<Record<string, { y: number; h: number }>>({});
  const startY = useRef(0); // where the finger went down, on the page
  const lastDy = useRef(0); // how far it had moved at the last move (a release's own position isn't always reliable)

  const measured = () => entries.map((e) => rows.current[e.story_id] ?? { y: 0, h: 0 });
  const save = (from: number, to: number) => {
    const next = movedTo(entries, from, to);
    if (next !== entries) onReorder(next.map((e) => e.story_id));
  };

  const handlers = {
    start(i: number, pageY: number) {
      startY.current = pageY;
      lastDy.current = 0;
      dragY.setValue(0);
      setDrag({ from: i, to: i, h: rows.current[entries[i].story_id]?.h ?? 0 });
      onDragging(true);
    },
    move(i: number, pageY: number) {
      const dy = pageY - startY.current;
      lastDy.current = dy;
      dragY.setValue(dy);
      const to = dropIndex(measured(), i, dy);
      setDrag((d) => (d && d.to !== to ? { ...d, to } : d));
    },
    end(i: number) {
      const dy = lastDy.current;
      const to = dropIndex(measured(), i, dy);
      setDrag(null);
      dragY.setValue(0);
      onDragging(false);
      save(i, to);
    },
    step(i: number, step: -1 | 1) {
      save(i, i + step);
    },
  };

  // How far a row that isn't held moves aside: by the held row's height, if the held row has passed it.
  const shift = (i: number) => {
    if (!drag || i === drag.from) return 0;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -(drag.h + GAP);
    if (drag.to < drag.from && i >= drag.to && i < drag.from) return drag.h + GAP;
    return 0;
  };

  return (
    <View style={{ gap: GAP }}>
      {entries.map((e, i) => (
        <Animated.View
          key={e.story_id}
          onLayout={(ev: LayoutChangeEvent) => {
            const { y, height } = ev.nativeEvent.layout;
            rows.current[e.story_id] = { y, h: height };
          }}
          style={{
            zIndex: drag?.from === i ? 2 : 0,
            elevation: drag?.from === i ? 8 : 0,
            transform: [{ translateY: drag?.from === i ? dragY : shift(i) }],
          }}
        >
          <ArrangeRow
            entry={e}
            coverUrl={coverUrls[e.story_id]}
            held={drag?.from === i}
            index={i}
            last={i === entries.length - 1}
            handlers={handlers}
            labels={{
              grip: t('library.dragHandle', { title: e.story.title }),
              up: t('library.moveUp', { title: e.story.title }),
              down: t('library.moveDown', { title: e.story.title }),
            }}
          />
        </Animated.View>
      ))}
    </View>
  );
}

type Handlers = {
  start(i: number, pageY: number): void;
  move(i: number, pageY: number): void;
  end(i: number): void;
  step(i: number, step: -1 | 1): void;
};

/** A compact row while arranging, so more of the list fits on the screen: cover, title, author and the handle. */
function ArrangeRow({
  entry,
  coverUrl,
  held,
  index,
  last,
  handlers,
  labels,
}: {
  entry: LibraryEntry;
  coverUrl?: string;
  held: boolean;
  index: number;
  last: boolean;
  handlers: Handlers;
  labels: { grip: string; up: string; down: string };
}) {
  const th = useTheme();
  const { c } = th;
  const s = entry.story;

  const y = (e: GestureResponderEvent) => e.nativeEvent.pageY;
  const actions = [...(index > 0 ? [{ name: 'moveUp', label: labels.up }] : []), ...(!last ? [{ name: 'moveDown', label: labels.down }] : [])];

  return (
    <View
      style={[
        th.card,
        { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s, paddingLeft: space.m },
        held ? { opacity: 0.95, transform: [{ scale: 1.02 }] } : null,
      ]}
    >
      <StoryCover story={s} customUrl={coverUrl} width={36} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="label" numberOfLines={1}>
          {s.title}
        </T>
        <T v="muted" numberOfLines={1}>
          {s.author_name}
        </T>
      </View>
      <View
        onStartShouldSetResponder={() => true}
        onStartShouldSetResponderCapture={() => true}
        onMoveShouldSetResponderCapture={() => true}
        onResponderTerminationRequest={() => false} // keep the row while the finger is down
        onResponderGrant={(e) => handlers.start(index, y(e))}
        onResponderMove={(e) => handlers.move(index, y(e))}
        onResponderRelease={() => handlers.end(index)}
        onResponderTerminate={() => handlers.end(index)}
        accessible
        accessibilityRole="button"
        accessibilityLabel={labels.grip}
        accessibilityActions={actions}
        onAccessibilityAction={(ev) => handlers.step(index, ev.nativeEvent.actionName === 'moveUp' ? -1 : 1)}
        style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center', cursor: 'grab' }}
      >
        <Feather name="menu" size={22} color={held ? c.primary : c.ink} />
      </View>
    </View>
  );
}
