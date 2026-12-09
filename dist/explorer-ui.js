(() => {
  const el = id => document.getElementById(id);
  const play = el('play'), shortcut = el('explorerPlay');
  function sync() {
    shortcut.disabled = play.disabled;
    shortcut.textContent = play.textContent.trim() === 'Pause' ? 'Pause simulation' : 'Play simulation';
    const schematic = el('population').value === 'full';
    el('schematicNote').hidden = !schematic;
    el('floodSummary').textContent = schematic ? 'Uniform' : el('floodMechanism').selectedOptions[0].textContent;
    el('advancedCapacity').hidden = false;
    el('capacitySummary').textContent = el('capTotal').textContent.replace('Total capacity: ', '');
  }
  shortcut.addEventListener('click', () => play.click());
  for (const id of ['population','peakDepth','floodMechanism','case']) el(id).addEventListener('change', sync);
  for (const id of ['applyCaps','resetCaps']) el(id).addEventListener('click', sync);
  new MutationObserver(sync).observe(play,{attributes:true,childList:true,subtree:true,characterData:true});
  new MutationObserver(sync).observe(el('capTotal'),{childList:true,subtree:true,characterData:true});
  sync();
})();
