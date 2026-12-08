import heapq

n = int(input())
start, finish = map(int, input().split())
r = int(input())

graph = [[] for _ in range(n + 1)]

for _ in range(r):
    u, departure, v, arrival = map(int, input().split())
    graph[u].append((departure, v, arrival))

for flights in graph:
    flights.sort()

inf = float("inf")
dist = [inf] * (n + 1)
dist[start] = 0
heap = [(0, start)]

while heap:
    current_time, u = heapq.heappop(heap)
    if current_time != dist[u]:
        continue

    flights = graph[u]
    while flights and current_time <= flights[-1][0]:
        _, v, arrival = flights.pop()

        if arrival < dist[v]:
            dist[v] = arrival
            heapq.heappush(heap, (arrival, v))

answer = dist[finish]
print(-1 if answer == inf else answer)