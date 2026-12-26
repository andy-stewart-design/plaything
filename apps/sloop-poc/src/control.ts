import type { Control } from "@plaything/sloop/sloop3";

export function control(
  container: Element,
  {
    label: name,
    min,
    max,
    options,
  }: Pick<Control, "label" | "min" | "max" | "options">,
  change: (value: number) => void,
) {
  const label = document.createElement("label");
  const value = document.createElement("span");
  const field = options
    ? document.createElement("select")
    : document.createElement("input");
  field.setAttribute("aria-label", name);
  if (field instanceof HTMLSelectElement) {
    for (const option of options ?? []) {
      field.add(new Option(option.label, String(option.value)));
    }
  } else {
    field.type = "range";
    field.min = String(min);
    field.max = String(max);
  }
  field.oninput = () => change(Number(field.value));
  label.append(name, value, field);
  container.append(label);
  function display(raw: number, text = String(raw)) {
    field.value = String(raw);
    if (field instanceof HTMLInputElement) {
      value.textContent = text;
      field.setAttribute("aria-valuetext", text);
    }
  }
  return { field, display };
}
