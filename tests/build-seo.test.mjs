// node --test: structured data helper
import { test } from "node:test";
import assert from "node:assert/strict";
import { jsonLd } from "../tools/build-seo.mjs";

test("jsonLd escapes < so data can never close the script element, and still round-trips", () => {
  const tag = jsonLd({ "@type": "Thing", name: "a </script><b> & 'q'" }), body = tag.slice(tag.indexOf(">") + 1, tag.lastIndexOf("</script>"));
  assert.ok(!body.includes("<"));
  assert.deepEqual(JSON.parse(body), { "@context": "https://schema.org", "@type": "Thing", name: "a </script><b> & 'q'" });
});
