n, s, t = map(int, input().split())

graph = []
for _ in range(n):
    row = list(map(int, input().split()))
    graph.append(row)

dist = [[float('inf')] * n for _ in range(n)]

for i in range(n):
    dist[i][i] = 0

for i in range(n):
    for j in range(n):
        if graph[i][j] != -1:
            dist[i][j] = graph[i][j]

for v in range(n):
    for i in range(n):
        for j in range(n):
            dist[i][j] = min(dist[i][j], dist[i][v] + dist[v][j])

if dist[s - 1][t - 1] == float('inf'):
    print(-1)
else:
    print(dist[s - 1][t - 1])