export const evaluateLadder = (rungs, tags) => {
  let newTags = { ...tags };
  let powerFlow = [];

  rungs.forEach((rung, rungIndex) => {
    let currentPower = true;
    let rungFlow = [];

    // Evaluasi kontak (seri dari kiri ke kanan)
    for (let i = 0; i < rung.contacts.length; i++) {
      const cell = rung.contacts[i];
      if (!cell) {
        currentPower = false;
      } else if (cell.type === 'NO') {
        currentPower = currentPower && newTags[cell.tag]?.value;
      } else if (cell.type === 'NC') {
        currentPower = currentPower && !newTags[cell.tag]?.value;
      }
      rungFlow.push(currentPower);
    }

    // Evaluasi Coil (Output)
    const coil = rung.coil;
    if (coil) {
      rungFlow.push(currentPower);
      if (newTags[coil.tag]?.value !== currentPower) {
        newTags[coil.tag] = { ...newTags[coil.tag], value: currentPower };
      }
    } else {
      rungFlow.push(false);
    }
    powerFlow.push(rungFlow);
  });

  return { updatedTags: newTags, powerFlow };
};