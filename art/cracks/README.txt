CRACK ART FOR THE BREAKABLE ROCK WALLS
=======================================

Draw black cracks on a transparent background and save them in this folder.

Format
  - PNG (or SVG), about 512 x 512.
  - The crack STARTS AT THE CENTRE of the image (that is where the ball hit).
  - Black on transparent. The game stamps it at the hit point, rotated and flipped at random,
    scaled to the wall, and clipped to the wall's shape.

File names (any number per set; more variety = less repetition)
  small-1.png, small-2.png ...     first soft hit  (stage 1)
  medium-1.png, medium-2.png ...   second soft hit (stage 2)
  large-1.png, large-2.png ...     third soft hit  (stage 3, one hit from breaking)
  rubble-1.png, rubble-2.png ...   OPTIONAL: chunks that fly off when the wall breaks
                                   (drawn faint over the light-grey generated chunks)

A set with no files falls back to the generated cracks / rubble for that stage.

After adding or changing files, rebuild the manifest (the game reads manifest.js, because a
page opened from file:// cannot list folders):
    python make_manifest.py        (run inside this folder)
or just tell Claude "rebuild the crack manifest".

Why the manifest embeds the images instead of listing file names: opened from file://, Chrome
blocks the game from reading its own canvas once it has drawn a plain image file, and the shadow
reader needs that canvas. Embedded (data:) images are fine. So do not point manifest.js at file
names by hand; run the script.

The three small-1 / medium-1 / large-1 PNGs shipped here are placeholders (exported from the
generated cracks). Delete them, or overwrite them with your own, then rebuild the manifest.
