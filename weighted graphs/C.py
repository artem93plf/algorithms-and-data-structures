import heapq


def dijkstra(graph, start):
    n = len(graph)
    dist = [float("inf")] * n
    parent = [-1] * n
    dist[start] = 0
    heap = [(0, start)]

    while heap:
        distance, u = heapq.heappop(heap)
        if distance != dist[u]:
            continue

        for v, weight in enumerate(graph[u]):
            if weight == -1:
                continue

            new_distance = distance + weight
            if new_distance < dist[v]:
                dist[v] = new_distance
                parent[v] = u
                heapq.heappush(heap, (new_distance, v))

    return dist, parent


n, s, f = map(int, input().split())
s -= 1
f -= 1
graph = [list(map(int, input().split())) for _ in range(n)]

dist, parent = dijkstra(graph, s)

if dist[f] == float("inf"):
    print(-1)
else:
    path = []
    vertex = f

    while vertex != -1:
        path.append(vertex + 1)
        vertex = parent[vertex]

    path.reverse()
    print(*path)