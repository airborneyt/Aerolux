# Shape nodes

**Shapes** are a generator subcategory that produces static fields without requiring an upstream input. Every shape shares common origin, rotation, fill/donut, border-thickness, and colour controls alongside its own geometry parameters. Colour accepts either a single palette entry or a **Velocity** gradient — synced across the field or triggered per pad.

| Node | Node ID | Behaviour |
| --- | --- | --- |
| [Circle](circle.md) | `circle` | Draws a static disc. |
| [Ellipse](ellipse.md) | `ellipse` | Draws a static ellipse with independent width and height. |
| [Square](square.md) | `square` | Draws a static square aligned to canvas axes prior to rotation. |
| [Rectangle](rectangle.md) | `rectangle` | Draws a static rectangle with independent width and height. |
| [Triangle](triangle.md) | `triangle` | Draws a static triangle in **Equilateral**, **Isosceles**, or **Right-angle** variants. |
| [Star](star.md) | `star` | Draws a static star with configurable point count and sharpness. |
| [Polygon](polygon.md) | `polygon` | Draws a static regular polygon with configurable side count. |
| [X](x.md) | `x` | Draws a static X from two intersecting bars. |
| [Plus](plus.md) | `plus` | Draws a static plus or cross. |
| [Heart](heart.md) | `heart` | Draws a scalable heart using the shared shape controls. |