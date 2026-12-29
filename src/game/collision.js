export function pointInRect(point, rect) {
  return point.x >= rect.x
    && point.x <= rect.x + rect.width
    && point.y >= rect.y
    && point.y <= rect.y + rect.height;
}

export function pointInCircle(point, circle) {
  const deltaX = point.x - circle.x;
  const deltaY = point.y - circle.y;
  return deltaX * deltaX + deltaY * deltaY <= circle.radius * circle.radius;
}

export function rectsIntersect(first, second) {
  return first.x < second.x + second.width
    && first.x + first.width > second.x
    && first.y < second.y + second.height
    && first.y + first.height > second.y;
}

export function circlesIntersect(first, second) {
  const radius = first.radius + second.radius;
  const deltaX = first.x - second.x;
  const deltaY = first.y - second.y;
  return deltaX * deltaX + deltaY * deltaY <= radius * radius;
}

export function clientPointToCanvas(clientX, clientY, bounds, width, height) {
  if (!bounds.width || !bounds.height) {
    return null;
  }
  return {
    x: ((clientX - bounds.left) / bounds.width) * width,
    y: ((clientY - bounds.top) / bounds.height) * height,
  };
}
