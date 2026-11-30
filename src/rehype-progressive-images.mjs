/**
 * Native progressive image loading for article content.
 * Browsers defer off-screen images and decode asynchronously, without a client
 * runtime or IntersectionObserver dependency.
 */
export default function rehypeProgressiveImages() {
  return (tree) => {
    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'element' && node.tagName === 'img') {
        node.properties ||= {};
        if (!node.properties.loading) node.properties.loading = 'lazy';
        if (!node.properties.decoding) node.properties.decoding = 'async';
        if (!node.properties.fetchPriority) node.properties.fetchPriority = 'low';
      }
      if (Array.isArray(node.children)) node.children.forEach(visit);
    };
    visit(tree);
  };
}
