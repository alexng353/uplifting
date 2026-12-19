import { Skia, ImageFormat, TextAlign } from "@shopify/react-native-skia";
import { cardLayout, fitFont, setCountLabel, workoutStats, type WorkoutCard } from "./workout-card";

const ink = "#FAFAFC",
  muted = "#B4B4BE",
  ember = "#FF914F";

// Render directly to a bitmap so offscreen rows and device text scaling never
// change the export. Paragraph handles font fallback and ellipsizes at the floor.
export function renderWorkoutCard(card: WorkoutCard) {
  const { width, height, top, rowHeight } = cardLayout(card.rows.length);
  const surface = Skia.Surface.Make(width, height);
  if (!surface) throw new Error("Unable to allocate workout card");
  const canvas = surface.getCanvas();
  const paint = Skia.Paint();
  const box = (x: number, y: number, w: number, h: number, color: string, r = 0) => {
    paint.setColor(Skia.Color(color));
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w, h), r, r), paint);
  };
  function line(
    value: string,
    x: number,
    center: number,
    w: number,
    size: number,
    color = ink,
    bold = false,
    align = TextAlign.Left,
  ) {
    const make = (fontSize: number) => {
      const builder = Skia.ParagraphBuilder.Make({ maxLines: 1, ellipsis: "…", textAlign: align });
      builder.pushStyle({
        fontFamilies: ["Helvetica Neue"],
        fontSize,
        color: Skia.Color(color),
        fontStyle: { weight: bold ? 700 : 400 },
      });
      builder.addText(value.replace(/\s+/g, " ").trim());
      const p = builder.build();
      // Native Skia 2.2 owns the builder lifetime, while CanvasKit exposes dispose.
      builder.dispose?.();
      p.layout(w);
      return p;
    };
    let p = make(size);
    const fitted = fitFont(size, p.getMaxIntrinsicWidth(), w);
    if (fitted < size) {
      p.dispose();
      p = make(fitted);
    }
    p.paint(canvas, x, center - p.getHeight() / 2);
    p.dispose();
  }
  try {
    canvas.clear(Skia.Color("#111114"));
    box(60, 60, 72, 9, ember, 4);
    line(card.date.toUpperCase(), 154, 64, 520, 26, ember, true);
    line(card.time, 676, 64, 344, 26, muted, false, TextAlign.Right);
    line(card.title, 56, card.gym ? 155 : 178, 968, 88, ink, true);
    if (card.gym) line(card.gym, 62, 232, 956, 32, muted);
    box(56, 286, 968, 132, "#232328", 30);
    workoutStats(card).forEach(([value, label], i) => {
      const x = 56 + 242 * i;
      if (i) box(x, 319, 2, 66, "#414149");
      line(value, x + 10, 332, 222, 48, ink, true, TextAlign.Center);
      line(label, x + 10, 382, 222, 26, muted, false, TextAlign.Center);
    });
    card.rows.forEach((row, i) => {
      const y = top + rowHeight * i;
      if (i) box(60, y, 960, 2, "#2D2D33");
      line(String(i + 1).padStart(2, "0"), 60, y + rowHeight * 0.36, 60, 26, ember, true);
      line(row.name, 134, y + rowHeight * 0.36, 680, Math.min(40, rowHeight * 0.34), ink, true);
      line(setCountLabel(row), 824, y + rowHeight * 0.36, 196, 27, ember, true, TextAlign.Right);
      line(row.details, 134, y + rowHeight * 0.7, 886, Math.min(32, rowHeight * 0.27), muted);
    });
    const base = height - 60;
    box(60, base - 6, 9, 15, ember, 4);
    box(75, base - 15, 9, 24, ember, 4);
    box(90, base - 24, 9, 33, ember, 4);
    line("Uplifting", 116, base - 6, 260, 34, ink, true);
    box(308, base - 4, 712, 2, "#37373E");
    surface.flush();
    const image = surface.makeImageSnapshot();
    try {
      return image.encodeToBytes(ImageFormat.PNG);
    } finally {
      image.dispose();
    }
  } finally {
    paint.dispose();
    surface.dispose();
  }
}
