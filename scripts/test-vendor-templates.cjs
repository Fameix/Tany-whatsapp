/* eslint-disable @typescript-eslint/no-require-imports */
// Vendor templates: starters, product naming and the service-messages-only rule. No database or network.
const assert = require("node:assert/strict");
async function main() {
  const model = await import("../lib/templates/model.ts");
  const { vendorStarters, vendorTemplateIssues, isVendorTemplateOf, newVendorTemplate, stopOffersLabel } = await import("../lib/templates/vendor-templates.ts");
  const products = ["retail", "eats", "motos"];
  const names = new Set();
  for (const product of products) {
    assert.ok(vendorStarters[product].length, `${product} has starters`);
    for (const starter of vendorStarters[product]) {
      assert.ok(!names.has(starter.name), starter.name); names.add(starter.name);
      const content = { ...model.emptyTemplate(), ...starter };
      assert.deepEqual([...model.validateTemplate(content), ...vendorTemplateIssues(product, content)], [], `${starter.key} can be submitted as it is`);
      assert.equal(starter.examples.length, model.templateVariables(starter.body).length);
      assert.ok(model.isSendableWithBodyParameters(model.metaComponents(content)));
      assert.doesNotMatch(starter.body, /customer|phone|address/i, "a shop's customer details stay out of Tany's messages");
      if (starter.category === "utility") assert.doesNotMatch(starter.body, /\b(?:offer|discount|upgrade|renew now|% off|save|hurry)\b/i, `${starter.key}: persuasive wording is Marketing`);
      else assert.ok(starter.buttons.some(button => button.text === stopOffersLabel), `${starter.key} can be stopped`);
      for (const other of products) assert.equal(isVendorTemplateOf(other, starter.name), other === product);
    }
  }
  const issue = (name, category = "utility", buttons = []) => vendorTemplateIssues("retail", { name, category, buttons }).map(item => item.field);
  assert.deepEqual(issue("retail_new_order"), []);
  for (const name of ["eats_new_order", "retail", "retail_", "new_order", "tany_login_code"]) assert.deepEqual(issue(name), ["name"], name);
  assert.deepEqual(issue("retail_offer", "marketing"), ["buttons"]);
  assert.deepEqual(issue("retail_offer", "marketing", [{ type: "QUICK_REPLY", text: stopOffersLabel }]), []);
  assert.equal(newVendorTemplate("motos").name, "motos_");

  // Header pictures: only the welcomes have one, the file exists, and Meta's format is right.
  const { existsSync, readFileSync } = require("node:fs");
  const { readHeaderImage } = await import("../lib/templates/header-image.ts");
  const pictured = products.flatMap(product => vendorStarters[product]).filter(starter => starter.picture);
  assert.deepEqual(pictured.map(starter => starter.key), ["eats_welcome_trial", "eats_welcome_free"]);
  for (const starter of pictured) assert.ok(existsSync(`public${starter.picture}`), starter.picture);
  const bytes = readFileSync("public/vendor-templates/eats-welcome.jpg");
  const image = await readHeaderImage(new Blob([bytes], { type: "text/html" }));
  assert.equal(image.type, "image/jpeg", "the type comes from the bytes");
  assert.match(image.id, model.headerImagePattern);
  const withImage = { ...model.emptyTemplate(), ...pictured[0], headerImage: image.id };
  assert.deepEqual(model.validateTemplate(withImage), []);
  assert.deepEqual(model.metaComponents(withImage, "4::h")[0], { type: "HEADER", format: "IMAGE", example: { header_handle: ["4::h"] } });
  assert.deepEqual(model.validateTemplate({ ...withImage, header: "Hello" }).map(item => item.field), ["header"]);
  assert.equal(model.isSendableWithBodyParameters(model.metaComponents(withImage)), false, "shop senders still refuse pictures");
  assert.equal(model.templateContentFrom({ headerImage: "../../etc" }).headerImage, "");
  for (const bad of [null, "x", new Blob([]), new Blob(["<svg/>"]), new Blob([new Uint8Array(900_001)])]) await assert.rejects(readHeaderImage(bad));
  console.log("PASS vendor templates");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
