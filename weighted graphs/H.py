n = int(input())

graph = []

for _ in range(n):
    row = list(map(int, input().split()))
    graph.append(row)

dist = [[0] * n for _ in range(n)]

for i in range(n):
    dist[i][i] = 1

for i in range(n):
    for j in range(n):
        dist[i][j] = graph[i][j]

for v in range(n):
    for i in range(n):
        for j in range(n):
            zn = dist[i][v] * dist[v][j]
            if dist[i][j] == 0:
                dist[i][j] = zn

for i in range(n):
    for j in range(n):
        print(dist[i][j])
    print()