import heapq


def dijkstra(graph, start):
    dist = [2009000999] * len(graph)
    dist[start] = 0
    heap = [(0, start)]

    while heap:
        distance, u = heapq.heappop(heap)

        if distance != dist[u]:
            continue

        for v, weight in graph[u]:
            new_distance = distance + weight

            if new_distance < dist[v]:
                dist[v] = new_distance
                heapq.heappush(heap, (new_distance, v))

    return dist


num = int(input())

for _ in range(num):
    n, m = map(int, input().split())
    graph = [[] for _ in range(n)]

    for _ in range(m):
        u, v, weight = map(int, input().split())
        graph[u].append((v, weight))
        graph[v].append((u, weight))

    start = int(input())
    dist = dijkstra(graph, start)
    print(*dist)