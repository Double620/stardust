const chains = [
  [0, 1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
  [0, 5, 9, 13, 17, 0],
];
export function icon(points) {
  const lines = chains.map(
    (ids) =>
      '<polyline points="' +
      ids.map((i) => points[i].x * 100 + ',' + points[i].y * 100).join(' ') +
      '"/>',
  );
  return '<svg aria-hidden="true" viewBox="0 0 100 100">' + lines.join('') + '</svg>';
}
const tau = 2 * Math.PI;
export function draw(canvas, points, aspect, live, numbers) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const dpr = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  if (!points) return;
  const width = live ? Math.min(w, h * aspect) : Math.min(w * 0.85, h - 70);
  const height = width / aspect;
  const pts = points.map(({ x, y }) => [
    w / 2 + ((live ? 1 - x : x) - 0.5) * width,
    h / 2 + (y - (live ? 0.5 : 0.48)) * height,
  ]);
  // Video uses object-fit:contain and is mirrored only for display.
  function circle(x, y, r, fill) {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    } else c.stroke();
  }
  function line(ids) {
    c.beginPath();
    ids.forEach((i) => c.lineTo(...pts[i]));
    c.stroke();
  }
  if (!live) {
    c.strokeStyle = '#b49fee30';
    const r = width * 0.54;
    circle(w / 2, h / 2, r);
    c.setLineDash([2, 6]);
    circle(w / 2, h / 2, r * 0.93);
    c.setLineDash([]);
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(-0.36);
    c.beginPath();
    c.ellipse(0, 0, Math.min(w * 0.46, r * 1.72), r * 0.39, 0, 0, tau);
    c.stroke();
    circle(r * 0.9, r * 0.33, 2.4, '#e8d5ff');
    c.restore();
    // A fixed seed keeps the star positions stable while switching examples.
    let seed = 154;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 430; i++) {
      circle(random() * w, random() * h, random() ** 4 * 1.15 + 0.24, '#dfd1ff77');
    }
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = '#b695ff1c';
    c.lineWidth = width * 0.085;
    chains.forEach(line);
    c.fillStyle = '#b899ff1c';
    c.fill();
    for (const ids of chains) {
      for (let k = 1; k < ids.length; k++) {
        const [x, y] = pts[ids[k - 1]],
          [u, v] = pts[ids[k]];
        for (let i = 0; i < Math.hypot(u - x, v - y) * 1.7; i++) {
          const t = random(),
            jitter = () => (random() + random() - 1) * width * 0.065;
          circle(
            x + (u - x) * t + jitter(),
            y + (v - y) * t + jitter(),
            random() * 0.89 + 0.18,
            '#e0c9ff91',
          );
        }
      }
    }
    c.lineWidth = 1;
    if (!numbers && w > 565) {
      for (const [i, name, dir] of [
        [8, '食指尖', -1],
        [0, '手腕', 1],
        [4, '拇指尖', -1],
      ]) {
        const [x, y] = pts[i],
          end = w / 2 + dir * Math.min(w * 0.37, width * 0.72);
        const ty = y + (i === 8 ? -8 : i === 0 ? -20 : 22);
        c.strokeStyle = '#d6befb80';
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + dir * 23, ty);
        c.lineTo(end, ty);
        c.stroke();
        c.fillStyle = '#e1d5ff';
        c.textAlign = dir < 0 ? 'right' : 'left';
        c.font = '13px system-ui';
        c.fillText(name + '  ' + String(i).padStart(2, '0'), end + dir * 7, ty + 4);
      }
    }
  }
  c.lineWidth = live ? 3 : 1.8;
  c.strokeStyle = live ? '#bea6ff' : '#e8dfff';
  c.shadowColor = live ? '#211729' : '#bd8bff';
  c.shadowBlur = live ? 3 : 8;
  chains.forEach(line);
  pts.forEach(([x, y], i) => {
    // Move colliding number labels away from the two meeting fingertips.
    if (
      numbers &&
      (i === 4 || i === 8) &&
      Math.hypot(pts[4][0] - pts[8][0], pts[4][1] - pts[8][1]) < 21
    ) {
      x = (pts[4][0] + pts[8][0]) / 2 + (i === 4 ? -11 : 11);
    }
    const end = i % 4 === 0;
    const radius = numbers ? 9 : end ? 5.4 : 3.7;
    circle(x, y, radius + 1.4, end ? '#efcc92' : '#b38bea');
    circle(x, y, radius, numbers ? '#1b1234' : end ? '#fff2ce' : '#f4eaff');
    if (numbers) {
      c.fillStyle = 'white';
      c.textAlign = 'center';
      c.font = '11px monospace';
      c.fillText(String(i), x, y + 3.5);
    }
  });
  c.shadowBlur = 0;
}
