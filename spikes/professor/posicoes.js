// Xadrez 3D · spike do professor: as 20 posições fixas e o lance de REFERÊNCIA.
// Gerado por um script da bancada (gera-posicoes.mjs, fora do repo); não editar à mão.
// Fontes (CC0): posições calmas = livro de aberturas do Lichess (github.com/lichess-org/chess-openings),
// lances do PGN jogados até a posição; puzzles = banco de puzzles do Lichess (database.lichess.org).
// ref.sf = bestmove do Stockfish 19 lite single no PC (Chrome headless, Worker), com EXATAMENTE a
// mesma sequência da página: ucinewgame, MultiPV 3, position fen, isready, "go nodes 250000 movetime 1500"
// (no PC a busca para pelos nós, nunca pelo tempo). Busca por nós em 1 thread é determinística: se o
// celular atingir os 250 mil nós e der outro lance, algo está errado no WASM. ref.lozza idem com
// MultiPV 1 e "go nodes 220000 movetime 1500", só onde parou pelos nós E repetiu igual em 2 passadas: o Lozza
// confere os nós de forma grosseira e NÃO é determinístico (na medição, 3 de 20 mudaram entre passadas);
// por isso a comparação do Lozza é só informativa. O SF repetiu 20 de 20 (mesmo lance e mesmo nº de nós).
// Referências medidas em 2026-12-14T05:53:32.424Z · Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.0.0 Safari/537.36
window.SPIKE_POSICOES = [
 {
  "id": "C19-28",
  "tipo": "calma",
  "nome": "French Defense: Winawer Variation, Positional Variation",
  "fen": "r1bqk2r/pp2nppp/2n1p3/2ppP3/3P4/P1PB1N2/2P2PPP/R1BQK2R b KQkq - 4 8",
  "fonte": "lichess-org/chess-openings (CC0): 1. e4 e6 2. d4 d5 3. Nc3 Bb4 4. e5 c5 5. a3 Bxc3+ 6. bxc3 Ne7 7. Bd3 Nbc6 8. Nf3",
  "ref": {
   "sf": {
    "best": "d8a5",
    "nodes": 250087,
    "depth": 15
   },
   "lozza": null
  }
 },
 {
  "id": "0SlKz",
  "tipo": "puzzle",
  "nome": "garfo · 928",
  "fen": "2q2r1k/4b1pp/3p4/1R2p3/1P2Qn2/1BB2P2/5P1P/3RK3 b - - 0 31",
  "fonte": "Lichess puzzle 0SlKz (CC0) https://lichess.org/game/4XrxOqfl#61",
  "ref": {
   "sf": {
    "best": "c8c3",
    "nodes": 250288,
    "depth": 16
   },
   "lozza": {
    "best": "c8c3",
    "nodes": 283078
   }
  }
 },
 {
  "id": "A70-1",
  "tipo": "calma",
  "nome": "Benoni Defense: Classical Variation",
  "fen": "rnbqkb1r/pp3p1p/3p1np1/2pP4/4P3/2N2N2/PP3PPP/R1BQKB1R b KQkq - 0 7",
  "fonte": "lichess-org/chess-openings (CC0): 1. d4 Nf6 2. c4 e6 3. Nf3 c5 4. d5 exd5 5. cxd5 d6 6. Nc3 g6 7. e4",
  "ref": {
   "sf": {
    "best": "a7a6",
    "nodes": 250107,
    "depth": 14
   },
   "lozza": {
    "best": "f8g7",
    "nodes": 238938
   }
  }
 },
 {
  "id": "0CJ7z",
  "tipo": "puzzle",
  "nome": "cravada · 1290",
  "fen": "8/ppR2pp1/4pr2/1k6/1r2P3/8/6P1/3R2K1 w - - 4 32",
  "fonte": "Lichess puzzle 0CJ7z (CC0) https://lichess.org/game/6y7Wg99z/black#62",
  "ref": {
   "sf": {
    "best": "c7b7",
    "nodes": 250192,
    "depth": 16
   },
   "lozza": {
    "best": "c7b7",
    "nodes": 236795
   }
  }
 },
 {
  "id": "B90-2",
  "tipo": "calma",
  "nome": "Sicilian Defense: Najdorf Variation, English Attack",
  "fen": "rn1qkb1r/1p3ppp/p2pbn2/4p3/4P3/1NN1B2P/PPP2PP1/R2QKB1R b KQkq - 0 8",
  "fonte": "lichess-org/chess-openings (CC0): 1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. h3",
  "ref": {
   "sf": {
    "best": "b8d7",
    "nodes": 250106,
    "depth": 13
   },
   "lozza": {
    "best": "f8e7",
    "nodes": 259202
   }
  }
 },
 {
  "id": "0FpwX",
  "tipo": "puzzle",
  "nome": "peça pendurada · 1672",
  "fen": "7k/2p1bR1B/1p5p/3P2pP/6P1/2p2K2/r7/8 w - - 0 50",
  "fonte": "Lichess puzzle 0FpwX (CC0) https://lichess.org/game/DHrs4C19/black#98",
  "ref": {
   "sf": {
    "best": "f7e7",
    "nodes": 250221,
    "depth": 15
   },
   "lozza": {
    "best": "f7e7",
    "nodes": 239635
   }
  }
 },
 {
  "id": "C56-3",
  "tipo": "calma",
  "nome": "Italian Game: Scotch Gambit, Max Lange Attack, Spielmann Defense",
  "fen": "r1bqk2r/pppp1ppp/2n5/2b1P3/2Bp2n1/5N2/PPP2PPP/RNBQ1RK1 w kq - 1 7",
  "fonte": "lichess-org/chess-openings (CC0): 1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Bc4 Nf6 5. O-O Bc5 6. e5 Ng4",
  "ref": {
   "sf": {
    "best": "c1f4",
    "nodes": 250261,
    "depth": 13
   },
   "lozza": {
    "best": "c1f4",
    "nodes": 254247
   }
  }
 },
 {
  "id": "0Y5FE",
  "tipo": "puzzle",
  "nome": "espeto · 1897",
  "fen": "1r2r3/5pp1/8/2pkb2p/3pR3/PP4P1/K2B3P/4R3 w - - 0 28",
  "fonte": "Lichess puzzle 0Y5FE (CC0) https://lichess.org/game/r2V6EGdR/black#54",
  "ref": {
   "sf": {
    "best": "e4e5",
    "nodes": 250261,
    "depth": 14
   },
   "lozza": {
    "best": "e4e5",
    "nodes": 232463
   }
  }
 },
 {
  "id": "D35-24",
  "tipo": "calma",
  "nome": "Queen's Gambit Declined: Exchange Variation",
  "fen": "rnbq1rk1/pp2bppp/2p2n2/3p4/3P4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8",
  "fonte": "lichess-org/chess-openings (CC0): 1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. e3 Be7 5. cxd5 exd5 6. Bd3 O-O 7. Nf3 c6",
  "ref": {
   "sf": {
    "best": "d1c2",
    "nodes": 250393,
    "depth": 15
   },
   "lozza": null
  }
 },
 {
  "id": "04Qx2",
  "tipo": "puzzle",
  "nome": "ataque descoberto · 2181",
  "fen": "2r2rk1/3pq2p/pb2p1B1/1p2P3/6Q1/P5P1/1n3PP1/2R2RK1 w - - 1 23",
  "fonte": "Lichess puzzle 04Qx2 (CC0) https://lichess.org/game/1VAO7hQy/black#44",
  "ref": {
   "sf": {
    "best": "g6e8",
    "nodes": 250176,
    "depth": 13
   },
   "lozza": {
    "best": "g6e8",
    "nodes": 230092
   }
  }
 },
 {
  "id": "E97-5",
  "tipo": "calma",
  "nome": "King's Indian Defense: Orthodox Variation, Bayonet Attack, Yepishin's Line",
  "fen": "r1bq1rk1/ppp1npbp/3p2p1/3Pp2n/1PP1P3/2N2N2/P1Q1BPPP/R1B2RK1 b - - 2 10",
  "fonte": "lichess-org/chess-openings (CC0): 1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. O-O Nc6 8. d5 Ne7 9. b4 Nh5 10. Qc2",
  "ref": {
   "sf": {
    "best": "f7f5",
    "nodes": 250174,
    "depth": 14
   },
   "lozza": null
  }
 },
 {
  "id": "08VUZ",
  "tipo": "puzzle",
  "nome": "mate em 2 · 1206",
  "fen": "6k1/5pp1/p7/1p2r1pn/7q/P4R1P/1PQ5/3R3K w - - 6 42",
  "fonte": "Lichess puzzle 08VUZ (CC0) https://lichess.org/game/OiUYNyzK/black#82",
  "ref": {
   "sf": {
    "best": "d1d8",
    "nodes": 250032,
    "depth": 22
   },
   "lozza": null
  }
 },
 {
  "id": "C42-13",
  "tipo": "calma",
  "nome": "Petrov's Defense: Classical Attack, Marshall Variation, Chinese Gambit",
  "fen": "rn1q1rk1/pp3ppp/2pb4/3p4/2PPn1b1/3B1N2/PP3PPP/RNBQR1K1 w - - 2 10",
  "fonte": "lichess-org/chess-openings (CC0): 1. e4 e5 2. Nf3 Nf6 3. Nxe5 d6 4. Nf3 Nxe4 5. d4 d5 6. Bd3 Bd6 7. O-O O-O 8. c4 c6 9. Re1 Bg4",
  "ref": {
   "sf": {
    "best": "d3e4",
    "nodes": 250055,
    "depth": 14
   },
   "lozza": null
  }
 },
 {
  "id": "0TE7j",
  "tipo": "puzzle",
  "nome": "vantagem · 1818",
  "fen": "2k4r/p1p3Q1/3b1n2/8/2pB1P2/PP6/2P1q1B1/5RK1 b - - 0 26",
  "fonte": "Lichess puzzle 0TE7j (CC0) https://lichess.org/game/A7DhGgSI#51",
  "ref": {
   "sf": {
    "best": "h8g8",
    "nodes": 250169,
    "depth": 16
   },
   "lozza": null
  }
 },
 {
  "id": "B21-22",
  "tipo": "calma",
  "nome": "Sicilian Defense: Smith-Morra Gambit Accepted, Morphy Defense",
  "fen": "r1bqk1nr/pp1p1ppp/2n1p3/2b5/2B1P3/2N2N2/PP3PPP/R1BQK2R w KQkq - 2 7",
  "fonte": "lichess-org/chess-openings (CC0): 1. e4 c5 2. d4 cxd4 3. c3 dxc3 4. Nxc3 Nc6 5. Nf3 e6 6. Bc4 Bc5",
  "ref": {
   "sf": {
    "best": "e1g1",
    "nodes": 250020,
    "depth": 14
   },
   "lozza": null
  }
 },
 {
  "id": "0Q1Sf",
  "tipo": "puzzle",
  "nome": "mate em 1 · 1500",
  "fen": "r1bq1kr1/ppp3p1/2np3p/2b3N1/3pP3/1QP5/P4PPP/RNB1K2R w KQ - 0 11",
  "fonte": "Lichess puzzle 0Q1Sf (CC0) https://lichess.org/game/JWAkZW5H/black#20",
  "ref": {
   "sf": {
    "best": "b3f7",
    "nodes": 250094,
    "depth": 19
   },
   "lozza": null
  }
 },
 {
  "id": "E06-30",
  "tipo": "calma",
  "nome": "Catalan Opening: Closed",
  "fen": "r2q1rk1/pb2bppp/npp1pn2/3p4/2PPP3/5NP1/PPQN1PBP/R1B2RK1 w - - 1 10",
  "fonte": "lichess-org/chess-openings (CC0): 1. d4 Nf6 2. c4 e6 3. g3 d5 4. Bg2 Be7 5. Nf3 O-O 6. O-O c6 7. Qc2 b6 8. Nbd2 Bb7 9. e4 Na6",
  "ref": {
   "sf": {
    "best": "a2a3",
    "nodes": 250139,
    "depth": 14
   },
   "lozza": null
  }
 },
 {
  "id": "0mu3G",
  "tipo": "puzzle",
  "nome": "garfo · 2056",
  "fen": "8/p1qk4/5n2/5b2/1Q3N2/P6P/6PK/8 w - - 3 41",
  "fonte": "Lichess puzzle 0mu3G (CC0) https://lichess.org/game/EQx5chL5/black#80",
  "ref": {
   "sf": {
    "best": "b4b5",
    "nodes": 250005,
    "depth": 17
   },
   "lozza": {
    "best": "b4b5",
    "nodes": 276009
   }
  }
 },
 {
  "id": "0WYjk",
  "tipo": "puzzle",
  "nome": "difícil · 2250",
  "fen": "r5k1/p4p2/1pp2P1p/4Pbp1/8/2qr4/4QBP1/1R3RK1 w - - 2 30",
  "fonte": "Lichess puzzle 0WYjk (CC0) https://lichess.org/game/zbrpxZZT/black#58",
  "ref": {
   "sf": {
    "best": "e2h5",
    "nodes": 250167,
    "depth": 14
   },
   "lozza": {
    "best": "e2h5",
    "nodes": 250780
   }
  }
 },
 {
  "id": "01zRs",
  "tipo": "puzzle",
  "nome": "difícil · 2236",
  "fen": "r4rk1/ppp3p1/7p/n2p1p2/3q2P1/P5P1/1PQN2P1/1B2RK1R b - - 0 19",
  "fonte": "Lichess puzzle 01zRs (CC0) https://lichess.org/game/PyrEMBG0#37",
  "ref": {
   "sf": {
    "best": "f5g4",
    "nodes": 250065,
    "depth": 15
   },
   "lozza": {
    "best": "f5g4",
    "nodes": 263406
   }
  }
 }
];
