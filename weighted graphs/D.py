import heapq


def dijkstra(graph, start):
    dist = [float("inf")] * len(graph)
    dist[start] = 0
    heap = [(0, start)]

    while heap:
        distance, u = heapq.heappop(heap)
        if distance != dist[u]:
            continue

        for v, cost in graph[u]:
            new_distance = distance + cost
            if new_distance < dist[v]:
                dist[v] = new_distance
                heapq.heappush(heap, (new_distance, v))

    return dist


n = int(input())
price = list(map(int, input().split()))
m = int(input())

graph = [[] for _ in range(n)]
for _ in range(m):
    u, v = map(int, input().split())
    u -= 1
    v -= 1

    graph[u].append((v, price[u]))
    graph[v].append((u, price[v]))

dist = dijkstra(graph, 0)
answer = dist[n - 1]
print(-1 if answer == float("inf") else answer)