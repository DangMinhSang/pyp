import { STANDARD_CHECKER_SOURCES, TESTLIB_HEADER, TESTLIB_LICENSE, TESTLIB_PROVENANCE } from './starter-kit-assets.js';

export { TESTLIB_PROVENANCE } from './starter-kit-assets.js';

export interface CheckerPreset {
  readonly id: string;
  readonly checker: string;
  readonly label: string;
  readonly description: string;
}

export interface StarterKitOptions {
  checker?: string;
  includeLibraries?: boolean;
  interactive?: boolean;
}

export interface StarterKit {
  checker: string;
  validator?: string;
  interactor?: string;
  files: Array<{
    name: string;
    type: 'source' | 'resource' | 'aux';
    content: string;
    sourceType?: string;
  }>;
  solutions: Array<{
    name: string;
    tag: 'MA';
    sourceType: string;
    content: string;
  }>;
  script: string;
  localFiles: Record<string, string>;
}

export const DEFAULT_CHECKER_PRESET = 'tokens';

export const CHECKER_PRESETS: readonly CheckerPreset[] = Object.freeze([
  {
    id: 'exact',
    checker: 'std::fcmp.cpp',
    label: 'Exact lines',
    description: 'Compare lines including spaces, using testlib line-ending handling.',
  },
  {
    id: 'tokens',
    checker: 'std::wcmp.cpp',
    label: 'Tokens',
    description: 'Compare tokens in order, ignoring whitespace between tokens.',
  },
  {
    id: 'integers',
    checker: 'std::ncmp.cpp',
    label: 'Integer sequence',
    description: 'Compare an ordered sequence of signed 64-bit integers.',
  },
  {
    id: 'integer',
    checker: 'std::icmp.cpp',
    label: 'Single integer',
    description: 'Compare one signed 32-bit integer.',
  },
  {
    id: 'float-4',
    checker: 'std::rcmp4.cpp',
    label: 'Real numbers (1e-4)',
    description: 'Compare real-number sequences with absolute or relative error at most 1e-4.',
  },
  {
    id: 'float-6',
    checker: 'std::rcmp6.cpp',
    label: 'Real numbers (1e-6)',
    description: 'Compare real-number sequences with absolute or relative error at most 1e-6.',
  },
  {
    id: 'float-9',
    checker: 'std::rcmp9.cpp',
    label: 'Real numbers (1e-9)',
    description: 'Compare real-number sequences with absolute or relative error at most 1e-9.',
  },
  {
    id: 'yes-no',
    checker: 'std::yesno.cpp',
    label: 'YES / NO',
    description: 'Compare one YES or NO token, ignoring case; adapt the A+B output first.',
  },
  {
    id: 'custom',
    checker: 'checker.cpp',
    label: 'Custom C++ checker',
    description: 'Start with a testlib checker comparing one signed 64-bit integer.',
  },
].map((preset) => Object.freeze(preset)));

export function resolveCheckerPreset(id: string): CheckerPreset {
  const preset = CHECKER_PRESETS.find((entry) => entry.id === id || entry.checker === id);
  if (!preset) {
    throw new Error(`Unknown checker preset "${id}". Choose: ${CHECKER_PRESETS.map((entry) => entry.id).join(', ')}`);
  }
  return preset;
}

const CPP_SOURCE_TYPE = 'cpp.gcc14-64-msys2-g++23';

const VALIDATOR_SOURCE = `#include "testlib.h"

int main(int argc, char* argv[]) {
    registerValidation(argc, argv);
    inf.readLong(-1000000000LL, 1000000000LL, "a");
    inf.readSpace();
    inf.readLong(-1000000000LL, 1000000000LL, "b");
    if (inf.curChar() == '\\r') {
        inf.readChar('\\r');
    }
    inf.readChar('\\n');
    inf.readEof();
    return 0;
}
`;

const GENERATOR_SOURCE = `#include "testlib.h"
#include <iostream>

int main(int argc, char* argv[]) {
    registerGen(argc, argv, 1);
    const long long first = rnd.next(-1000000000LL, 1000000000LL);
    const long long second = rnd.next(-1000000000LL, 1000000000LL);
    std::cout << first << ' ' << second << '\\n';
    return 0;
}
`;

const CHECKER_SOURCE = `#include "testlib.h"

int main(int argc, char* argv[]) {
    registerTestlibCmd(argc, argv);
    const long long expected = ans.readLong();
    if (!ans.seekEof()) {
        quitf(_fail, "Expected a single integer in the jury answer");
    }
    const long long actual = ouf.readLong();
    if (!ouf.seekEof()) {
        quitf(_wa, "Expected a single integer in the participant output");
    }
    if (actual != expected) {
        quitf(_wa, "expected %lld, found %lld", expected, actual);
    }
    quitf(_ok, "sum is %lld", actual);
}
`;

const INTERACTOR_SOURCE = `#include "testlib.h"
#include <iostream>

int main(int argc, char* argv[]) {
    registerInteraction(argc, argv);
    const long long first = inf.readLong(-1000000000LL, 1000000000LL, "a");
    const long long second = inf.readLong(-1000000000LL, 1000000000LL, "b");
    std::cout << first << ' ' << second << std::endl;
    const long long actual = ouf.readLong();
    tout << actual << std::endl;
    if (actual != first + second) {
        quitf(_wa, "expected %lld, found %lld", first + second, actual);
    }
    quitf(_ok, "sum is %lld", actual);
}
`;

const MAIN_SOURCE = `#include <iostream>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    long long first;
    long long second;
    if (!(std::cin >> first >> second)) {
        return 1;
    }
    std::cout << first + second << std::endl;
    return 0;
}
`;

function buildLocalReadme(preset: CheckerPreset, includeLibraries: boolean, interactive: boolean): string {
  const checkerSource = preset.id === 'custom'
    ? 'files/source/checker.cpp'
    : `checkers/${preset.checker.slice('std::'.length)}`;
  const checkerInstructions = includeLibraries || preset.id === 'custom'
    ? `g++ -std=c++17 -O2 -I . ${checkerSource} -o build/checker`
    : 'Download the selected official checker from the pinned commit into checkers/ before compiling it.';
  const libraryInstructions = includeLibraries
    ? 'testlib.h, LICENSE.testlib, TESTLIB-PROVENANCE.json and checkers/*.cpp are bundled verbatim. Initialization and local builds need no network. A C++ compiler must already be installed.'
    : `Libraries were omitted. Before compiling testlib tools, supply testlib.h from ${TESTLIB_PROVENANCE.repository} at commit ${TESTLIB_PROVENANCE.commit} and retain its LICENSE. Standard checker sources must be supplied from the same commit. MAIN uses only the C++ standard library.`;
  const presetTable = CHECKER_PRESETS.map((entry) => `| ${entry.id} | ${entry.checker} | ${entry.description} |`).join('\n');
  return `# Local Polygon starter

Input: exactly two integers a and b, -1000000000 <= a,b <= 1000000000, separated by one space and followed by a newline (LF or CRLF on every platform). Output: a+b followed by a newline. The existing sample remains 2 3 / 5. The generator accepts a seed through testlib, for example gen 1.

Selected checker: ${preset.id} (${preset.checker}).
${preset.id === 'yes-no' ? '\nThe yes-no checker requires YES/NO output. This kit deliberately preserves the A+B statement, MAIN and sample. Change the statement, solution and all sample answers before using this preset.\n' : ''}
${libraryInstructions}

The helper sources belong in files/source/ and MAIN in solutions/main.cpp. Files listed under localFiles are relative to the workspace root. They are local development assets and must not be added to Polygon files: Polygon already provides testlib.h and std:: checkers. Upload validator.cpp, gen.cpp, optional checker.cpp/interactor.cpp and MAIN through the workspace manifest.

## Checker presets

| Preset | Polygon checker | Comparison |
| --- | --- | --- |
${presetTable}

The exact preset is the official fcmp line comparator, not a byte-for-byte binary comparator. Integer means signed 32-bit; integers and the custom starter accept signed 64-bit. The A+B bounds keep every sum inside the signed 32-bit range.

## Build and run on Linux/macOS (Bash)

Run from the workspace root:

\`\`\`sh
mkdir -p build
g++ -std=c++17 -O2 -I . files/source/validator.cpp -o build/validator
g++ -std=c++17 -O2 -I . files/source/gen.cpp -o build/gen
g++ -std=c++17 -O2 solutions/main.cpp -o build/main
${checkerInstructions}
./build/gen 1 > build/input.txt
./build/validator < build/input.txt
./build/main < build/input.txt > build/answer.txt
./build/checker build/input.txt build/answer.txt build/answer.txt
printf '2 3\\n' | ./build/main
\`\`\`

The final sample command prints 5. Checker arguments are input file, participant output, jury answer. The smoke check above compares MAIN with itself; use separate expected answers and wrong participant outputs to verify a new checker. Seeds in script.txt generate test indices 2, 3 and 4, leaving index 1 for the workspace sample.

## Build and run on Windows (PowerShell)

Run from the workspace root with MinGW-w64 g++ on PATH:

\`\`\`powershell
New-Item -ItemType Directory -Force build | Out-Null
g++ -std=c++17 -O2 -I . files/source/validator.cpp -o build/validator.exe
g++ -std=c++17 -O2 -I . files/source/gen.cpp -o build/gen.exe
g++ -std=c++17 -O2 solutions/main.cpp -o build/main.exe
${includeLibraries || preset.id === 'custom' ? `g++ -std=c++17 -O2 -I . ${checkerSource} -o build/checker.exe` : '# Supply the selected checker source before compiling build/checker.exe.'}
cmd /c ".\\build\\gen.exe 1 > build\\input.txt"
cmd /c ".\\build\\validator.exe < build\\input.txt"
cmd /c ".\\build\\main.exe < build\\input.txt > build\\answer.txt"
.\\build\\checker.exe build/input.txt build/answer.txt build/answer.txt
\`\`\`

Native redirection through cmd avoids PowerShell version differences in encoding, byte-order marks and stdin redirection. Both command sets assume libraries are available and a non-YES/NO A+B checker is selected.
${interactive ? `
## Interactive protocol

The interactor reads the same two integers from the test file, sends one line containing a and b to the participant, then flushes. MAIN reads that line, prints a+b, flushes and exits. The interactor reads one integer, records it in its output file and checks the sum. There are no query counts or additional messages. It deliberately does not wait for EOF on the participant pipe.

Compile files/source/interactor.cpp with the same -I . option. A live runner must connect interactor stdout to MAIN stdin and MAIN stdout to interactor stdin. Start the interactor with input.txt interaction.out; run the selected checker afterward on input.txt interaction.out answer.txt. Polygon supplies this runner. To smoke-test a recorded correct response locally in Bash:

\`\`\`sh
g++ -std=c++17 -O2 -I . files/source/interactor.cpp -o build/interactor
./build/interactor build/input.txt build/interaction.out < build/answer.txt
./build/checker build/input.txt build/interaction.out build/answer.txt
\`\`\`

Adapt the protocol, interactive statement and MAIN together when changing this example.
` : ''}
## Upstream provenance

Repository: ${TESTLIB_PROVENANCE.repository}
Pinned commit: ${TESTLIB_PROVENANCE.commit}
License: MIT; retain LICENSE.testlib and the notices already present in testlib.h.
Header SHA-256: ${TESTLIB_PROVENANCE.files[0].sha256}
The provenance JSON records byte sizes, SHA-256 and Git blob SHA-1 for every bundled upstream file. Source text is embedded in the SDK, so standalone CLI bundles need no template directory at runtime.
`;
}

export function buildStarterKit(options: StarterKitOptions = {}): StarterKit {
  const preset = resolveCheckerPreset(options.checker ?? DEFAULT_CHECKER_PRESET);
  const includeLibraries = options.includeLibraries ?? true;
  const interactive = options.interactive ?? false;
  const files: StarterKit['files'] = [
    { name: 'validator.cpp', type: 'source', sourceType: CPP_SOURCE_TYPE, content: VALIDATOR_SOURCE },
    { name: 'gen.cpp', type: 'source', sourceType: CPP_SOURCE_TYPE, content: GENERATOR_SOURCE },
  ];
  if (preset.id === 'custom') {
    files.push({ name: 'checker.cpp', type: 'source', sourceType: CPP_SOURCE_TYPE, content: CHECKER_SOURCE });
  }
  if (interactive) {
    files.push({ name: 'interactor.cpp', type: 'source', sourceType: CPP_SOURCE_TYPE, content: INTERACTOR_SOURCE });
  }
  const localFiles: Record<string, string> = {
    'README.local.md': buildLocalReadme(preset, includeLibraries, interactive),
  };
  if (includeLibraries) {
    localFiles['testlib.h'] = TESTLIB_HEADER;
    localFiles['LICENSE.testlib'] = TESTLIB_LICENSE;
    localFiles['TESTLIB-PROVENANCE.json'] = `${JSON.stringify(TESTLIB_PROVENANCE, null, 2)}\n`;
    for (const [name, content] of Object.entries(STANDARD_CHECKER_SOURCES)) {
      localFiles[`checkers/${name}`] = content;
    }
  }
  return {
    checker: preset.checker,
    validator: 'validator.cpp',
    ...(interactive ? { interactor: 'interactor.cpp' } : {}),
    files,
    solutions: [{ name: 'main.cpp', tag: 'MA', sourceType: CPP_SOURCE_TYPE, content: MAIN_SOURCE }],
    script: 'gen 1 > 2\ngen 2 > 3\ngen 3 > 4\n',
    localFiles,
  };
}
