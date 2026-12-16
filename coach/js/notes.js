(function (root) {
  function splitNotes(text) {
    if (!text) return [];
    return String(text)
      .split(/[。！？；;\n]+/)
      .map(function (s) {
        return s.replace(/^[、，,\s]+|[、，,\s]+$/g, "").trim();
      })
      .filter(Boolean);
  }

  function labeledNoteItems(steps) {
    var out = [];
    for (var i = 0; i < steps.length; i++) {
      var st = steps[i];
      var parts = splitNotes(st.notes);
      if (!parts.length) continue;
      for (var j = 0; j < parts.length; j++) {
        out.push(st.name + "：" + parts[j]);
      }
    }
    return out;
  }

  function withLoopClone(items) {
    if (!items || !items.length) return [];
    if (items.length === 1) return items.slice();
    return items.concat([items[0]]);
  }

  function nextMarqueeIndex(index, itemCount, hasClone) {
    if (itemCount <= 0) return 0;
    var next = index + 1;
    if (hasClone) {
      if (next >= itemCount) return 0;
      return next;
    }
    return next % itemCount;
  }

  function shouldSnapToStart(index, itemCount, hasClone) {
    return !!(hasClone && itemCount > 1 && index === itemCount - 1);
  }

  var api = {
    splitNotes: splitNotes,
    labeledNoteItems: labeledNoteItems,
    withLoopClone: withLoopClone,
    nextMarqueeIndex: nextMarqueeIndex,
    shouldSnapToStart: shouldSnapToStart,
  };

  root.CoachNotes = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
