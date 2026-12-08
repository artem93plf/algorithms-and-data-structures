import heapq


def earliest_arrival(graph, finish):
    dist = [float("inf")] * len(graph)
    dist[1] = 0
    heap = [(0, 1)]

    while heap:
        current_time, u = heapq.heappop(heap)

        if current_time != dist[u]:
            continue

        if u == finish:
            return current_time

        for v, departure, arrival in graph[u]:
            if current_time <= departure and arrival < dist[v]:
                dist[v] = arrival
                heapq.heappush(heap, (arrival, v))

    return -1


data = iter(map(int, open(0).read().split()))
n = next(data)
finish = next(data)
m = next(data)

graph = [[] for _ in range(n + 1)]

for _ in range(m):
    k = next(data)
    u, departure = next(data), next(data)

    for _ in range(k - 1):
        v, arrival = next(data), next(data)
        graph[u].append((v, departure, arrival))
        u, departure = v, arrival

print(earliest_arrival(graph, finish))