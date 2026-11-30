// A static reader for the excerpts and goal states exported by build-classics.py.
function categoryGroup(name) {
  const group = document.createElement("optgroup");
  group.label = name;
  if (
    CSS.supports("appearance", "base-select") &&
    CSS.supports("selector(::picker(select))")
  ) {
    const legend = document.createElement("legend");
    legend.textContent = name;
    group.append(legend);
  }
  return group;
}

export function setupCollection(catalog, select, onSelect) {
  const proofs = new Map(catalog.proofs.map((proof) => [proof.id, proof]));
  const topics = Map.groupBy
    ? Map.groupBy(catalog.proofs, (proof) => proof.topic)
    : catalog.proofs.reduce((groups, proof) => {
        if (!groups.has(proof.topic)) groups.set(proof.topic, []);
        groups.get(proof.topic).push(proof);
        return groups;
      }, new Map());
  const method = document.getElementById("method");
  for (const name of [...new Set(catalog.proofs.map((p) => p.method))].sort())
    method.add(new Option(name, name));
  const grid = document.getElementById("proof-index");
  const basics = categoryGroup("Getting started");
  basics.append(...select.options);
  for (const [topic, items] of topics) {
    const group = categoryGroup(topic);
    const section = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = topic;
    section.append(heading);
    const list = document.createElement("ul");
    for (const proof of items) {
      group.append(new Option(proof.name, proof.id));
      const li = document.createElement("li");
      li.dataset.method = proof.method;
      const a = document.createElement("a");
      a.href = "#" + proof.id;
      a.textContent = proof.name;
      a.onclick = () => {
        document.getElementById("catalog-index").open = false;
      };
      li.append(a);
      list.append(li);
    }
    section.append(list);
    grid.append(section);
    select.append(group);
  }
  select.append(basics);
  method.onchange = () => {
    for (const section of grid.children) {
      const items = [...section.querySelectorAll("li")];
      for (const li of items)
        li.hidden = Boolean(method.value && li.dataset.method !== method.value);
      section.hidden = items.every((li) => li.hidden);
    }
  };
  const navigate = () => {
    let id = location.hash.slice(1);
    if (![...select.options].some((o) => o.value === id))
      id = catalog.proofs[0].id;
    select.value = id;
    onSelect(id, proofs.get(id));
  };
  select.onchange = () => {
    location.hash = select.value;
  };
  window.addEventListener("hashchange", navigate);
  document.getElementById("catalog-index").hidden = false;
  navigate();
}

export function proofModel(p, prelude) {
  let start = 0;
  const rows = p.rows.map((r, index) => {
    const row = { ...r, index, start };
    start += r.source.length + 2;
    return row;
  });
  const prefix = prelude.split("\n").concat("", "namespace ProofNotebook", "");
  const suffix = ["", "end ProofNotebook"];
  const code = [...prefix, ...rows.flatMap((row) => row.code), ...suffix].join(
    "\n",
  );
  return { rows, code, prefix, complete: true };
}
