import { authenticate } from "../shopify.server";

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const { orderId, key, value } = await request.json();
  const ownerId = "gid://shopify/Order/" + orderId;
  await admin.graphql(
    "mutation orderMetafieldSet($input: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $input) { metafields { key value } userErrors { field message } } }",
    { variables: { input: [{ ownerId, namespace: "custom", key, value, type: "single_line_text_field" }] } }
  );
  return Response.json({ ok: true });
};