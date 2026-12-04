import { gameMenu, customerName } from './game-copy.js';

// The method is printed on the order face from the moment the guest carries
// it. Reading the ticket never swaps its texture or requires an upside-down
// wrist flip. WebGL and the illustrated renderer share this physical print.
function rows(context, value, width, fontSize) {
  const result = []; let row = '';
  const measure = text => context.measureText?.(text)?.width ?? text.length * fontSize * .53;
  for (const word of value.split(/\s+/)) {
    const next = row ? `${row} ${word}` : word;
    if (row && measure(next) > width) { result.push(row); row = word; } else row = next;
  }
  if (row) result.push(row);
  return result;
}

export function paintTicketFace(context, order = {}, width = 512, height = 720) {
  const c = context, recipe = gameMenu(order.menu || 'egg'), index = order.index || 0;
  c.save(); c.scale(width / 512, height / 720);
  c.fillStyle = '#f5ecda'; c.fillRect(0, 0, 512, 720);
  c.strokeStyle = '#bfaa7f'; c.lineWidth = 2; c.strokeRect(24, 24, 464, 672);
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = '#405b45';
  c.font = '600 20px sans-serif'; c.fillText('MORNING COUNTER', 256, 65);
  c.strokeStyle = '#d1c2a0'; c.beginPath(); c.moveTo(55, 89); c.lineTo(457, 89); c.stroke();
  c.font = '34px Georgia'; c.fillStyle = '#284b35';
  const title = rows(c, recipe.name, 420, 34);
  title.forEach((line, i) => c.fillText(line, 256, 138 + i * 37));
  const titleBottom = 138 + (title.length - 1) * 37;
  c.font = '17px sans-serif'; c.fillStyle = '#716b52';
  c.fillText(`TABLE ${String(index + 1).padStart(2, '0')}  ·  ${customerName(index)}`, 256, titleBottom + 34);
  c.textAlign = 'left'; c.font = '18px sans-serif'; c.fillStyle = '#748064';
  const ingredients = rows(c, recipe.ingredients.join(' · '), 410, 18);
  ingredients.forEach((line, i) => c.fillText(line, 51, titleBottom + 72 + i * 23));
  const headingY = titleBottom + 108 + (ingredients.length - 1) * 23;
  c.font = '600 18px sans-serif'; c.fillStyle = '#284b35'; c.fillText('METHOD', 51, headingY);
  // Reserve the lower corners for thumbs. The text never expands into the
  // grip band, including the longer cheese instructions.
  let size = 28, methodRows, methodHeight;
  do {
    c.font = `${size}px sans-serif`;
    methodRows = recipe.steps.map((step, i) => rows(c, `${i + 1}. ${step}`, 410, size));
    methodHeight = methodRows.reduce((height, lines) => height + lines.length * (size + 5) + 9, 0);
    if (headingY + 34 + methodHeight <= 586 || size <= 23) break;
    size--;
  } while (true);
  let y = headingY + 35;
  for (const lines of methodRows) {
    for (const line of lines) { c.fillText(line, 51, y); y += size + 5; }
    y += 9;
  }
  c.textAlign = 'center'; c.fillStyle = '#8b7d5c'; c.font = 'italic 18px Georgia';
  c.fillText('A little breakfast, made with care.', 256, 661);
  c.restore();
}

export function paintTicketBack(context, width = 512, height = 720) {
  const c = context; c.save(); c.scale(width / 512, height / 720);
  c.fillStyle = '#f5ecda'; c.fillRect(0, 0, 512, 720);
  c.strokeStyle = '#d1c2a0'; c.lineWidth = 2; c.strokeRect(24, 24, 464, 672);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#7d866b';
  c.font = '26px Georgia'; c.fillText('Morning Counter', 256, 342);
  c.font = 'italic 19px Georgia'; c.fillText('made slowly, served warmly', 256, 380); c.restore();
}
