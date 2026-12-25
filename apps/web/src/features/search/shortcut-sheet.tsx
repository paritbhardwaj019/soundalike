import { Fragment } from "react";
import { Keycap } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

const SHORTCUTS: [keys: string[], action: string][] = [
  [["/"], "Focus search"],
  [["↑", "↓"], "Move through sounds. While playing, you hear each one"],
  [["←", "→"], "Move between a row's controls"],
  [["space"], "Play or stop"],
  [["S"], "Find similar"],
  [["D"], "Download"],
  [["esc"], "Clear search and stop"],
  [["?"], "This sheet"],
];

export function ShortcutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard" variant="sheet">
      <dl className="shortcuts">
        {SHORTCUTS.map(([keys, action]) => (
          <Fragment key={action}>
            <dt>
              {keys.map((key) => (
                <Keycap key={key}>{key}</Keycap>
              ))}
            </dt>
            <dd>{action}</dd>
          </Fragment>
        ))}
      </dl>
    </Dialog>
  );
}
