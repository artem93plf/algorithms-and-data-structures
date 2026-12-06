import heapq
n, s, f = map(int, input().split())

def dijkstra(graph, start):
    dist = [float('inf')] * len(graph)
    dist[start] = 0
    heap = [(0, start)]

    while heap:
        distation, node = heapq.heappop(heap)
        if distation != dist[node]:
            continue

        for v, w in enumerate(graph[node]):
            if w == -1:
                continue
            new_dist = distation + w

            if new_dist < dist[v]:
                dist[v] = new_dist
                heapq.heappush(heap, (new_dist, v))
    return dist

graph = []
for i in range(n):
    row = list(map(int, input().split()))
    graph.append(row)

result = dijkstra(graph, s - 1)
if result[f - 1] != float('inf'):
    print(result[f - 1])
else:
    print('-1')

