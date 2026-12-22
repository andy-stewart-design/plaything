import { createMemo, Show } from "solid-js";
import {
  arpModes,
  arpOrders,
  arpRates,
  type ArpSettings,
} from "@plaything/sloop";
import { title } from "../notes";
import type { Session } from "../session";
import { Slider } from "./Controls";
import styles from "./Editor.module.css";

export function ArpEditor(props: { session: Session; track: number }) {
  const settings = createMemo(() =>
    props.session
      .score()
      .track(props.track + 1)
      .arp(),
  );
  function configure(change: Partial<ArpSettings>) {
    const track = props.track + 1;
    void props.session.run((s) => s.track(track).arp(change));
  }

  return (
    <div class={styles.fields} role="group" aria-label="Arpeggiator">
      <label>
        Arp mode
        <select
          value={settings().mode}
          onChange={(e) =>
            configure({ mode: arpModes[e.currentTarget.selectedIndex] })
          }
        >
          {arpModes.map((mode) => (
            <option value={mode}>{title(mode.replace(/[A-Z]/g, " $&"))}</option>
          ))}
        </select>
      </label>
      <Show when={settings().mode !== "off"}>
        <label>
          Rate
          <select
            value={settings().rate}
            onChange={(e) =>
              configure({ rate: arpRates[e.currentTarget.selectedIndex] })
            }
          >
            {arpRates.map((rate) => (
              <option value={rate}>{rate}</option>
            ))}
          </select>
        </label>
        <label>
          Note order
          <select
            value={settings().order}
            onChange={(e) =>
              configure({ order: arpOrders[e.currentTarget.selectedIndex] })
            }
          >
            {arpOrders.map((order) => (
              <option value={order}>
                {order === "note" ? "By pitch" : "As entered"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Octaves
          <select
            value={settings().octaves}
            onChange={(e) =>
              configure({ octaves: Number(e.currentTarget.value) })
            }
          >
            {[1, 2, 3, 4].map((octaves) => (
              <option value={octaves}>{octaves}</option>
            ))}
          </select>
        </label>
        <Slider
          name="Gate"
          min={1}
          max={127}
          value={settings().gate}
          change={(gate) => configure({ gate })}
        />
        <Slider
          name="Arp swing"
          min={0}
          max={100}
          value={settings().swing}
          change={(swing) => configure({ swing })}
        />
        <Slider
          name="Probability"
          min={0}
          max={127}
          value={settings().probability}
          change={(probability) => configure({ probability })}
        />
        <p class={styles.hint}>
          Arp rate is independent of track division. Ties extend the arp; rests
          stop it. Arp pulses replace step ratchets, slide, accent and velocity.
        </p>
      </Show>
    </div>
  );
}
