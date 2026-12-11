// Click an item of the top-bar menus the way a person does: open the menu
// group (or the collapsed Menu on narrow screens) first.
export async function menuClick(pg, sel) {
  if (await pg.locator('#btn-menu').isVisible()) {
    if (!(await pg.locator('#menus.open').count())) await pg.click('#btn-menu');
    return pg.click(sel);
  }
  const trig = pg.locator(`.mgroup:has(${sel}) .mtrig`);
  if (await trig.count()) await trig.click();
  await pg.click(sel);
}
