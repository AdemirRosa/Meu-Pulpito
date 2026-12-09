# Meu Púlpito

Aplicativo pessoal para organizar mensagens, estudos bíblicos e a preparação para ministrações.

## Plataformas

- PWA responsiva para Android, iPhone/iPad, tablets e Windows.
- Pode ser instalada pelo navegador compatível.
- Interface adaptável para celular, tablet e computador.
- Recursos principais da PWA funcionam offline depois do primeiro carregamento.

## Recursos da versão inicial

- Biblioteca pessoal de mensagens e estudos.
- Editor de esboços com introdução, tópicos, versículos, explicações, aplicações, ilustrações e conclusão.
- Modo pregação com navegação entre seções e cronômetro visual.
- Prévia de apresentação em slides.
- Catálogo das traduções comerciais solicitadas (ARC, ARA, NVI, NBV, ACF, NVT, NTLH, KJA e KJF), com situação de licenciamento, titular identificado e links oficiais para consulta ou pedido de autorização. As edições protegidas só serão ativadas no leitor após a confirmação da licença e de uma fonte autorizada.
- A edição Biblica® Open Nova Bíblia Viva 2007 (ONBV) está integrada ao leitor com texto local completo, comparação e pesquisa em toda a Bíblia. O arquivo oficial USFM é convertido durante o build, com SHA-256 fixado e validado contra o ZIP conferido; o processo verifica 66 livros, 1.189 capítulos e 31.105 versículos. A fonte Open.Bible informa Creative Commons Atribuição-CompartilhaIgual 4.0 Internacional (CC BY-SA 4.0), copyright © 2007, 2010 Biblica, Inc. O leitor exibe os créditos e o link oficial; o arquivo ONBV é armazenado em cache após o primeiro acesso para leitura offline. A edição aberta ONBV não é apresentada como automaticamente idêntica à edição comercial NBV.
- Leitor bíblico conectado à API aberta Midvash para ALM1911, BL, BPM e NVA, e aos arquivos locais ONBV, JFAAL, NTB-BR e Tradução Brasileira de 1917: lista de livros, navegação por capítulos, busca por referência, filtro de palavras no capítulo, comparação entre traduções abertas e favoritos. O seletor mantém somente versões completas, com Antigo e Novo Testamento.
- Pesquisa textual em todas as traduções abertas integradas: a pesquisa local percorre ONBV, JFAAL, NTB-BR e TB 1917; nas versões da Midvash, os capítulos são consultados em lotes de até 50 referências. A busca confirma palavras inteiras.
- Biblioteca de estudos bíblicos organizada por tema, referência e método, com edição, busca e conversão de estudo em esboço de pregação.
- Assistente de estudo: prepara um roteiro de pesquisa para copiar no ChatGPT; a resposta pode ser colada no estudo e guardada no dispositivo.
- Traduções abertas integradas no leitor: Almeida 1911 (ALM1911), Bíblia Livre (BL), Bíblia Portuguesa Mundial (BPM), João Ferreira de Almeida Atualizada Livre (JFAAL), Bíblia Nova Versão de Acesso Livre (NVA), Biblica® Open Nova Bíblia Viva 2007 (ONBV), Nova Tradução BibliaTodo (NTB-BR) e Tradução Brasileira de 1917 (TB 1917). Todas contêm Antigo e Novo Testamento. A NTB-BR está integrada a partir do pacote USFM oficial, com atribuição e preservação integral do texto.
- Cache local dos livros e capítulos já consultados para leitura offline posterior.
- Caderno pessoal de referências bíblicas, identificando a tradução associada a cada anotação.
- Agenda de compromissos.
- Anotações pessoais.
- Backup e restauração em arquivo JSON.
- Dados salvos localmente no navegador/dispositivo.



### Catálogo de traduções gratuitas em português

| Sigla | Tradução | Cobertura | Licença/condição |
|---|---|---|---|
| ALM1911 | Almeida 1911 | 66 livros | Domínio público |
| BL | Bíblia Livre (Almeida 1819) | 66 livros | CC BY 4.0 Brasil |
| BPM | Bíblia Portuguesa Mundial | 66 livros | Domínio público |
| JFAAL | João Ferreira de Almeida Atualizada Livre | 66 livros | CC BY 3.0 Brasil |
| NVA | Bíblia Nova Versão de Acesso Livre | 66 livros | CC BY-SA 4.0 |
| ONBV | Biblica® Open Nova Bíblia Viva 2007 | 66 livros | CC BY-SA 4.0 |
| NTB-BR | Nova Tradução BibliaTodo | 66 livros | Licença gratuita de uso e distribuição digital, com atribuição |
| TB 1917 | Tradução Brasileira (1917) | 66 livros | Domínio público |

- A API Midvash oferece sete versões em português, mas o Meu Púlpito exibe apenas as cinco que contêm os dois testamentos: ALM1911, BL, BPM, NVA e ONBV. BLPT e TFT foram retiradas do catálogo do leitor por conterem somente o Novo Testamento. O NT-A1819A, também parcial e com licença que não permite adaptação, não é exibido.
- A Tradução Brasileira de 1917 foi adicionada como edição completa em domínio público. O pacote usado informa ano 1917 e Public Domain; o build fixa o commit e valida o hash Git do arquivo, os 66 livros, 39 livros do Antigo Testamento, 27 do Novo e 1.189 capítulos.
- JFAAL: texto atualizado a partir da edição de Almeida de 1911, com atualização principalmente auxiliada por IA segundo a documentação do projeto. O build baixa uma revisão fixa do repositório `BibliaJFAAL/JFAAL`, valida 66 livros, 1.189 capítulos e 31.102 versículos e converte o JSON para o formato local do leitor. Crédito: Marcos Cristiano Alves Ferreira, setembro de 2024; CC BY 3.0 Brasil.
- NTB-BR: a página oficial da BibliaTodo autoriza distribuição digital em aplicativos e leitura offline, sem royalties, preservando o texto e a atribuição. A versão está no catálogo como pendente até que o arquivo JSON/USFM oficial seja importado. Crédito oficial: “Bíblia Sagrada, Nova Tradução BibliaTodo (NTB-BR). Publicada por BibliaTodo Bible Society, selo editorial da BibliaTodo LLC.”
- A edição “Novo Testamento: Versão Fácil de Ler” do World Bible Translation Center não é redistribuída integralmente: a permissão pública consultada limita a citação sem autorização escrita a 50 versículos.

### Fonte e reprodução da ONBV

- Fonte oficial: https://open.bible/bibles/biblica-open-nova-b%C3%ADblia-viva-2007
- Arquivo USFM oficial: https://ebible.org/Scriptures/poronbv_usfm.zip
- SHA-256 do arquivo conferido: `7737bf255a0c79d0d802e28d032672e81d275fbddae23da054341ed5e153b79c`.
- Licença do texto: Creative Commons BY-SA 4.0. A atribuição é exibida no leitor. A apresentação digital converte a estrutura USFM para leitura por versículos; marcações editoriais, notas de rodapé e instruções de diagramação não são exibidas como texto bíblico.
- `npm run dev` e `npm run build` executam `scripts/build-onbv.mjs` e `scripts/build-jfaal.mjs`. Os scripts baixam fontes oficiais fixadas, validam licenças, estrutura e contagens de livros/capítulos/versículos e interrompem a compilação se a validação falhar.

### Fonte e reprodução da Tradução Brasileira (1917)

- Registro da Digital Bible Society: https://arc.dbs.org/data/scripture/PORTB1/index.html
- O registro identifica a Tradução Brasileira de 1917 como cânon protestante completo e domínio público.
- Pacote de texto utilizado: https://github.com/nehemiaharchives/bbl/tree/df9c98ae79293ca5acd9f4290c446432dfba35ba/resources/bblpacks
- O manifesto do pacote informa o nome “Tradução Brasileira”, ano 1917 e “Public Domain”. O build valida o hash Git do ZIP, os 66 livros, os 39 livros do Antigo Testamento, os 27 do Novo e 1.189 capítulos.
- A atribuição e a indicação de domínio público ficam nos metadados do arquivo local.

### Fonte e reprodução da JFAAL

- Fonte do projeto: https://github.com/BibliaJFAAL/JFAAL
- Arquivo utilizado: `atualizada/1911-JFAAtualizadaLivre.json`, no commit fixado `5d41ae97bbe1fee9c48d8a3a36404addbb149621`.
- Licença do texto: Creative Commons Atribuição 3.0 Brasil (CC BY 3.0 BR). Crédito: Marcos Cristiano Alves Ferreira, setembro de 2024.
- O build valida 66 livros, 1.189 capítulos e 31.102 versículos antes de gerar `public/data/jfaal.json`. O texto é preservado; apenas a estrutura é normalizada para o leitor.

### Fonte e condições da NTB-BR

- Fonte oficial: https://www.bibliatodo.org/pt/ntb-br/
- A BibliaTodo autoriza a distribuição digital do texto integral em sites e aplicativos, inclusive leitura offline, sem royalties, desde que o texto e a atribuição sejam preservados e comentários/acréscimos sejam distinguidos.
- Crédito oficial: “Bíblia Sagrada, Nova Tradução BibliaTodo (NTB-BR). Publicada por BibliaTodo Bible Society, selo editorial da BibliaTodo LLC. https://www.bibliatodo.org/pt/ntb-br/”.
- O build importa o pacote USFM oficial, preserva o texto e valida os 66 livros e 1.189 capítulos antes de gerar o arquivo local.

## Publicação da versão PWA

A aplicação fica na pasta `web/`. O workflow **Publicar Meu Púlpito (PWA)** compila a aplicação e publica o conteúdo de `web/dist` no GitHub Pages quando há alterações na pasta `web/` ou quando o workflow é executado manualmente.

Depois que o GitHub Pages estiver habilitado para usar **GitHub Actions**, a publicação ficará disponível em:

https://ademirrosa.github.io/Aplicativo-Pregador-Completo/

## Recursos planejados

- Sincronização em nuvem entre dispositivos.
- Projeção sincronizada por QR Code/código de pareamento.
- Integração autorizada das edições exatas ARC, ARA, NVI, NBV, ACF e NVT. ARC/ARA/NVT constam no catálogo da API.Bible sob licença Standard, sujeita ao plano e aos termos; a NVI exige consulta específica à Biblica; a NBV original não deve ser confundida com a edição aberta ONBV; a ACF tem limites de citação publicados pela SBTB. A leitura integral de cada edição só será ativada com licença adequada.
- A Biblica informa que licenças para a Bíblia completa ou Novo Testamento são concedidas apenas a entidades legais registradas, não a indivíduos. A política também exige licença expressa para qualquer uso de conteúdo Biblica conectado a IA; como o Meu Púlpito possui assistente de IA, a autorização precisa contemplar esse recurso.
- Integração autorizada das edições exatas ARC, ARA, NVI, NBV, ACF e NVT. O leitor não substitui essas edições por traduções livres; cada uma será ativada após confirmação de licença e fonte autorizada.
- Integração direta com API de IA dentro do aplicativo, após configurar um serviço de backend seguro; a versão atual prepara o prompt e abre o ChatGPT, sem armazenar chaves de API.
- Assistente para estruturar apresentações.
- Importação e exportação de apresentações.

## Versão Android nativa anterior

A pasta `app/` mantém a primeira versão Android nativa, com armazenamento local e workflow próprio para gerar APK de teste.

Para compilar o APK:
1. Abra a aba **Actions** do repositório.
2. Execute **Compilar APK Android**.
3. Baixe o artefato **Pregador-Completo-debug** após a conclusão.

## Privacidade

Na versão PWA inicial, mensagens, agenda, anotações, estudos e referências ficam armazenados localmente no navegador do dispositivo. A pesquisa bíblica consulta a API pública Midvash em lotes de capítulos para as versões hospedadas por ela; ONBV e JFAAL são pesquisadas localmente nos arquivos da aplicação. O assistente de estudo abre o ChatGPT em outra aba e copia o roteiro preparado; a resposta só é guardada no Meu Púlpito quando o usuário a cola e salva. Faça backups periódicos em **Configurações**. A sincronização em nuvem será implementada em uma etapa posterior.

## Configuração da sincronização Supabase

O cliente web usa a URL do projeto e a chave publishable pública. A chave pública pode estar no frontend; nunca coloque service_role ou secret key no aplicativo.

1. No painel Supabase, abra SQL Editor e execute o conteúdo de supabase/schema.sql.
2. Em Authentication → URL Configuration, defina o Site URL como https://ademirrosa.github.io/Aplicativo-Pregador-Completo/ e inclua essa URL em Redirect URLs.
3. Publique o site novamente pelo workflow Publicar Meu Púlpito (PWA).
4. No aplicativo, abra Configurações → Conta e sincronização, crie uma conta com e-mail e senha e confirme o e-mail, caso a confirmação esteja habilitada.
5. Entre com a mesma conta nos outros dispositivos. A biblioteca sincroniza mensagens, agenda, anotações, referências, favoritos, pastas e estudos.

A tabela public.user_backups usa Row Level Security (RLS): cada usuário autenticado só pode ler e alterar a própria linha, vinculada a auth.uid(). O backup é um documento JSON por conta e usa a regra de última gravação; evite editar simultaneamente a mesma biblioteca em vários dispositivos. Os dados continuam no armazenamento local do navegador mesmo quando o usuário sai da conta ou fica sem internet.

Se a tabela ainda não existir, o aplicativo exibirá erro de sincronização até que o SQL seja executado. O cadastro e o login usam Supabase Auth; ajuste a confirmação de e-mail conforme sua preferência no painel Supabase.

## Modo Data Show

- Segunda tela independente para projeção, com celular como controle e computador/tablet ligado ao projetor como tela de exibição.
- Conexão temporária por código/link, sincronizada em tempo real pelo Supabase Realtime Broadcast e Presence.
- A tela do projetor não exibe menus, anotações privadas nem controles do pregador.
