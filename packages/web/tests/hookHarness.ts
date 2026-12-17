type Dependencies = readonly unknown[] | undefined;
type Effect = () => void | (() => void);
type Slot = { value?: unknown; dependencies?: Dependencies; cleanup?: () => void; setter?: (value: unknown) => void };

let active: HookHarness<unknown> | null = null;

const equal = (left: Dependencies, right: Dependencies) => Boolean(left && right &&
  left.length === right.length && left.every((value, index) => Object.is(value, right[index])));

export class HookHarness<Result> {
  slots: Slot[] = [];
  cursor = 0;
  dirty = true;
  effects: Array<() => void> = [];
  result!: Result;

  constructor(readonly component: () => Result) {}

  flush(): Result {
    let renders = 0;
    while (this.dirty) {
      if (++renders > 50) throw new Error('Hook harness render loop');
      this.dirty = false;
      this.cursor = 0;
      active = this as HookHarness<unknown>;
      try {
        this.result = this.component();
      } finally {
        active = null;
      }
      for (const effect of this.effects.splice(0)) effect();
    }
    return this.result;
  }

  rerender(): Result {
    this.dirty = true;
    return this.flush();
  }

  unmount() {
    for (const slot of this.slots) slot.cleanup?.();
  }
}

function nextSlot() {
  if (!active) throw new Error('No active hook harness');
  const harness = active;
  const index = harness.cursor++;
  const initial = index >= harness.slots.length;
  if (initial) harness.slots.push({});
  return { harness, slot: harness.slots[index], initial };
}

export const hookRuntime = {
  useState(initialValue: unknown) {
    const { harness, slot, initial } = nextSlot();
    if (initial) {
      slot.value = typeof initialValue === 'function' ? initialValue() : initialValue;
      slot.setter = (value: unknown) => {
        const next = typeof value === 'function' ? value(slot.value) : value;
        if (!Object.is(next, slot.value)) {
          slot.value = next;
          harness.dirty = true;
        }
      };
    }
    return [slot.value, slot.setter];
  },
  useRef(initialValue: unknown) {
    const { slot, initial } = nextSlot();
    if (initial) slot.value = { current: initialValue };
    return slot.value;
  },
  useMemo(factory: () => unknown, dependencies: Dependencies) {
    const { slot, initial } = nextSlot();
    if (initial || !equal(slot.dependencies, dependencies)) slot.value = factory();
    slot.dependencies = dependencies;
    return slot.value;
  },
  useCallback(callback: unknown, dependencies: Dependencies) {
    return hookRuntime.useMemo(() => callback, dependencies);
  },
  useEffect(effect: Effect, dependencies: Dependencies) {
    const { harness, slot, initial } = nextSlot();
    if (initial || !equal(slot.dependencies, dependencies)) {
      slot.dependencies = dependencies;
      harness.effects.push(() => {
        slot.cleanup?.();
        slot.cleanup = effect() || undefined;
      });
    }
  },
};

export async function settle() {
  for (let turn = 0; turn < 40; turn++) await Promise.resolve();
}

export function deferred<Value>() {
  let resolve!: (value: Value) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<Value>((accept, fail) => { resolve = accept; reject = fail; });
  return { promise, resolve, reject };
}
