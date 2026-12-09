package br.com.ademir.pregadorcompleto;

import android.app.*;
import android.os.*;
import android.content.*;
import android.graphics.*;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.view.*;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;

public class MainActivity extends Activity {
    private static final String PREF = "pregador_local";
    private static final Set<String> TRUSTED_DOCUMENT_AUTHORITIES = new HashSet<>(Arrays.asList(
            "com.android.externalstorage.documents",
            "com.android.providers.downloads.documents",
            "com.android.providers.media.documents"
    ));
    private static final String KEY = "items";
    private static final String[] CATS = {"Sermões", "Estudos bíblicos", "Mensagens", "Biblioteca"};
    private final int GOLD = Color.rgb(212,175,55), BG = Color.rgb(16,16,16), PANEL = Color.rgb(31,31,31);
    private JSONArray items = new JSONArray();
    private LinearLayout root, body;
    private String category = "Sermões";
    private int fontSize = 28;
    private CountDownTimer timer;
    private long timerStart;
    private TextView timerText;
    private final ArrayList<CheckBox> checks = new ArrayList<>();

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        load();
        home();
    }

    private void load() {
        try { items = new JSONArray(getSharedPreferences(PREF,0).getString(KEY,"[]")); }
        catch(Exception e) { items = new JSONArray(); }
    }
    private void save() {
        getSharedPreferences(PREF,0).edit().putString(KEY,items.toString()).apply();
    }
    private TextView text(String s, int size, int color) {
        TextView t = new TextView(this); t.setText(s); t.setTextSize(size); t.setTextColor(color);
        t.setPadding(12,10,12,10); return t;
    }
    private LinearLayout column() {
        LinearLayout l = new LinearLayout(this); l.setOrientation(1); return l;
    }
    private LinearLayout row() {
        LinearLayout l = new LinearLayout(this); l.setOrientation(0); l.setGravity(Gravity.CENTER_VERTICAL); return l;
    }
    private void base(String title) {
        root = column(); root.setBackgroundColor(BG);
        ScrollView scroll = new ScrollView(this);
        body = column(); body.setPadding(16,12,16,24);
        TextView h = text("✦  PREGADOR COMPLETO",20,GOLD); h.setTypeface(null,1);
        root.addView(h);
        TextView sub = text(title,25,Color.WHITE); sub.setTypeface(null,1); root.addView(sub);
        scroll.addView(body); root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        setContentView(root);
        Button back = button("⌂  Início"); back.setOnClickListener(v -> home()); root.addView(back);
    }
    private Button button(String s) {
        Button b = new Button(this); b.setText(s); b.setTextColor(Color.BLACK); b.setAllCaps(false);
        b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(GOLD));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1,-2); p.setMargins(0,6,0,6); b.setLayoutParams(p); return b;
    }
    private void addButton(String s, Runnable r) {
        Button b=button(s); b.setOnClickListener(v->r.run()); body.addView(b);
    }
    private EditText edit(String hint, String value, int lines) {
        EditText e=new EditText(this); e.setHint(hint); e.setHintTextColor(0xff999999); e.setTextColor(Color.WHITE);
        e.setText(value); e.setTextSize(16); e.setMinLines(lines); e.setGravity(Gravity.TOP);
        e.setPadding(14,12,14,12); e.setBackgroundTintList(android.content.res.ColorStateList.valueOf(GOLD));
        body.addView(e); return e;
    }
    private void home() {
        base("Sua ferramenta de preparação");
        TextView welcome=text("Prepare, organize e ministre com tranquilidade. Seus conteúdos ficam salvos neste aparelho.",16,0xffdddddd);
        body.addView(welcome);
        for(String c:CATS) addButton("✦  "+c,()->list(c));
        addButton("⏱  Cronômetro de ministração",()->timerScreen());
        addButton("☑  Checklist de preparação",()->checklist());
        addButton("📄  Exportar conteúdo em PDF",()->choosePdf());
        addButton("⬆  Fazer backup",()->backup());
        addButton("⬇  Restaurar backup",()->restore());
        body.addView(text("Modo offline • Dados armazenados no aparelho",12,0xffaaaaaa));
    }
    private void list(String cat) {
        category=cat; base(cat);
        addButton("+  Novo conteúdo",()->editor(-1));
        boolean found=false;
        for(int i=0;i<items.length();i++) {
            JSONObject o=items.optJSONObject(i); if(o==null || !cat.equals(o.optString("category"))) continue;
            found=true; final int index=i;
            LinearLayout card=column(); card.setBackgroundColor(PANEL);
            TextView title=text(o.optString("title","Sem título"),19,GOLD); title.setTypeface(null,1); card.addView(title);
            card.addView(text(o.optString("reference",""),13,0xffcccccc));
            TextView preview=text(o.optString("content",""),14,Color.WHITE); preview.setMaxLines(3); card.addView(preview);
            Button open=button("Abrir / editar"); open.setOnClickListener(v->editor(index)); card.addView(open);
            Button present=button("Modo apresentação"); present.setOnClickListener(v->present(index)); card.addView(present);
            Button del=button("Excluir"); del.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff555555));
            del.setOnClickListener(v->new AlertDialog.Builder(this).setMessage("Excluir este conteúdo?")
                .setNegativeButton("Cancelar",null).setPositiveButton("Excluir",(d,w)->{remove(index);list(cat);}).show());
            card.addView(del); LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,8,0,8);body.addView(card,p);
        }
        if(!found) body.addView(text("Ainda não há conteúdo nesta seção. Toque em “Novo conteúdo” para começar.",15,0xffcccccc));
    }
    private void remove(int index) {
        JSONArray n=new JSONArray(); for(int i=0;i<items.length();i++) if(i!=index)n.put(items.opt(i)); items=n;save();
    }
    private void editor(int index) {
        JSONObject old=index>=0?items.optJSONObject(index):new JSONObject();
        base(index>=0?"Editar conteúdo":"Novo conteúdo");
        EditText title=edit("Título",old.optString("title",""),1);
        EditText ref=edit("Referência bíblica (ex.: João 3:16)",old.optString("reference",""),1);
        EditText content=edit("Escreva aqui sua mensagem, estudo ou anotações...",old.optString("content",""),12);
        Spinner spinner=new Spinner(this); ArrayAdapter<String> a=new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,CATS);
        spinner.setAdapter(a); int selected=Arrays.asList(CATS).indexOf(old.optString("category",category)); spinner.setSelection(Math.max(0,selected)); body.addView(spinner);
        addButton("Salvar conteúdo",()->{
            if(title.getText().toString().trim().isEmpty()){title.setError("Informe um título");return;}
            try {
                JSONObject o=new JSONObject(); o.put("title",title.getText().toString());o.put("reference",ref.getText().toString());
                o.put("content",content.getText().toString());o.put("category",spinner.getSelectedItem().toString());
                JSONArray n=new JSONArray(); for(int i=0;i<items.length();i++)if(i!=index)n.put(items.opt(i));
                n.put(o);items=n;save();((InputMethodManager)getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(title.getWindowToken(),0);
                list(o.optString("category"));
            }catch(Exception e){toast("Não foi possível salvar.");}
        });
    }
    private void present(int index) {
        JSONObject o=items.optJSONObject(index); if(o==null)return;
        final String content=o.optString("title")+"\n\n"+o.optString("reference")+"\n\n"+o.optString("content");
        base("Modo apresentação");
        TextView slide=text(content,fontSize,Color.WHITE); slide.setGravity(Gravity.CENTER); body.addView(slide,new LinearLayout.LayoutParams(-1,0,1));
        addButton("A−  Diminuir letras",()->{fontSize=Math.max(16,fontSize-2);slide.setTextSize(fontSize);});
        addButton("A+  Aumentar letras",()->{fontSize=Math.min(48,fontSize+2);slide.setTextSize(fontSize);});
        addButton("Tela cheia",()->getWindow().getDecorView().setSystemUiVisibility(5894|1024|512));
    }
    private void timerScreen() {
        base("Cronômetro de ministração");
        timerText=text("00:00",48,GOLD);timerText.setGravity(Gravity.CENTER);body.addView(timerText);
        addButton("Iniciar / continuar",()->{
            if(timer!=null)timer.cancel(); timerStart=System.currentTimeMillis();
            timer=new CountDownTimer(24*60*60*1000L,1000){public void onTick(long m){long s=(System.currentTimeMillis()-timerStart)/1000;timerText.setText(String.format(Locale.getDefault(),"%02d:%02d",s/60,s%60));}public void onFinish(){} }.start();
        });
        addButton("Pausar",()->{if(timer!=null)timer.cancel();});
        addButton("Zerar",()->{if(timer!=null)timer.cancel();timerStart=System.currentTimeMillis();timerText.setText("00:00");});
    }
    private void checklist() {
        base("Checklist de preparação"); checks.clear();
        String[] tasks={"Definir o tema da mensagem","Escolher a passagem bíblica","Estudar o contexto do texto","Organizar introdução e conclusão","Separar referências e anotações","Orar e revisar a mensagem","Conferir horário e materiais"};
        for(String s:tasks){CheckBox c=new CheckBox(this);c.setText(s);c.setTextColor(Color.WHITE);c.setTextSize(16);body.addView(c);checks.add(c);}
        addButton("Limpar checklist",()->{for(CheckBox c:checks)c.setChecked(false);});
    }
    private void choosePdf() {
        if(items.length()==0){toast("Cadastre um conteúdo antes de exportar.");return;}
        String[] names=new String[items.length()];for(int i=0;i<items.length();i++)names[i]=items.optJSONObject(i).optString("title","Conteúdo "+(i+1));
        new AlertDialog.Builder(this).setTitle("Escolha o conteúdo").setItems(names,(d,w)->createPdf(items.optJSONObject(w))).show();
    }
    private byte[] pendingPdfBytes;
    private void createPdf(JSONObject o) {
        try {
            PdfDocument pdf=new PdfDocument();
            PdfDocument.PageInfo info=new PdfDocument.PageInfo.Builder(595,842,1).create();
            PdfDocument.Page page=pdf.startPage(info);
            Canvas canvas=page.getCanvas(); Paint p=new Paint(3);
            p.setColor(Color.BLACK); p.setTextSize(22);
            canvas.drawText(o.optString("title"),40,55,p);
            p.setTextSize(13); p.setColor(0xff666666);
            canvas.drawText(o.optString("reference"),40,82,p);
            p.setColor(Color.BLACK); p.setTextSize(15);
            String[] words=o.optString("content").split("\\s+");
            String line=""; int y=120;
            for(String word:words) {
                String next=line.isEmpty()?word:line+" "+word;
                if(p.measureText(next)>510) {
                    canvas.drawText(line,40,y,p); y+=23; line=word;
                    if(y>800) {
                        pdf.finishPage(page); page=pdf.startPage(info);
                        canvas=page.getCanvas(); y=55;
                    }
                } else line=next;
            }
            if(!line.isEmpty()) canvas.drawText(line,40,y,p);
            pdf.finishPage(page);
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            pdf.writeTo(bytes); pdf.close(); pendingPdfBytes=bytes.toByteArray();
            Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.setType("application/pdf");
            i.putExtra(Intent.EXTRA_TITLE,"Pregador-"+System.currentTimeMillis()+".pdf");
            startActivityForResult(i,3);
        } catch(Exception e) { toast("Falha ao gerar PDF: "+e.getMessage()); }
    }
    private static final int MAX_BACKUP_BYTES = 16 * 1024 * 1024;

    private Uri checkedDocument(Intent data, int mode) throws IOException {
        Uri uri = data.getData();
        if (uri == null || !"content".equals(uri.getScheme())
                || !android.provider.DocumentsContract.isDocumentUri(this, uri)) {
            throw new IOException("Documento inválido.");
        }
        String authority = uri.getAuthority();
        if (authority == null || !TRUSTED_DOCUMENT_AUTHORITIES.contains(authority)) {
            throw new IOException("Provedor de documentos não confiável.");
        }
        android.content.pm.ProviderInfo provider = getPackageManager()
                .resolveContentProvider(authority, 0);
        if (provider == null || provider.applicationInfo == null
                || provider.applicationInfo.uid == android.os.Process.myUid()
                || !provider.exported || !provider.grantUriPermissions
                || !"android.permission.MANAGE_DOCUMENTS".equals(provider.readPermission)
                || !"android.permission.MANAGE_DOCUMENTS".equals(provider.writePermission)
                || (data.getFlags() & mode) != mode
                || checkUriPermission(uri, android.os.Process.myPid(),
                        android.os.Process.myUid(), mode) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            throw new IOException("Acesso ao documento não autorizado.");
        }
        return uri;
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (res != RESULT_OK || data == null || (req != 1 && req != 2 && req != 3)) return;
        try {
            Uri uri = checkedDocument(data, req == 2 ? Intent.FLAG_GRANT_READ_URI_PERMISSION
                    : Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            if (req == 3 || req == 1) {
                byte[] bytes = req == 3 ? pendingPdfBytes : items.toString(2).getBytes("UTF-8");
                if (bytes == null) throw new IOException("PDF indisponível.");
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IOException("Documento indisponível.");
                    out.write(bytes);
                }
                if (req == 3) pendingPdfBytes = null;
                toast(req == 3 ? "PDF exportado." : "Backup salvo.");
            } else {
                JSONArray restored;
                try (InputStream in = getContentResolver().openInputStream(uri);
                     ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                    if (in == null) throw new IOException("Documento indisponível.");
                    byte[] buf = new byte[8192]; int n;
                    while ((n = in.read(buf)) != -1) {
                        if (n > MAX_BACKUP_BYTES - bytes.size()) throw new IOException("Backup muito grande.");
                        bytes.write(buf, 0, n);
                    }
                    JSONTokener parser = new JSONTokener(bytes.toString("UTF-8"));
                    Object value = parser.nextValue();
                    if (!(value instanceof JSONArray) || parser.nextClean() != 0)
                        throw new IOException("Backup inválido.");
                    restored = (JSONArray) value;
                    for (int j = 0; j < restored.length(); j++) {
                        JSONObject item = restored.getJSONObject(j);
                        for (String key : new String[]{"title", "reference", "content", "category"}) {
                            if (!(item.opt(key) instanceof String)) throw new IOException("Backup inválido.");
                        }
                        if (item.getString("title").trim().isEmpty() || !Arrays.asList(CATS).contains(item.getString("category")))
                            throw new IOException("Backup inválido.");
                    }
                }
                final JSONArray candidate = restored;
                new AlertDialog.Builder(this).setMessage("Restaurar este backup e substituir os conteúdos atuais?")
                    .setNegativeButton("Cancelar", null).setPositiveButton("Restaurar", (d,w) -> {
                        if (getSharedPreferences(PREF,0).edit().putString(KEY,candidate.toString()).commit()) {
                            items = candidate; toast("Backup restaurado."); home();
                        } else toast("Não foi possível salvar o backup.");
                    }).show();
            }
        } catch (Exception e) { toast("Não foi possível concluir a operação com segurança."); }
    }
    private void backup(){Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);i.setType("application/json");i.addCategory(Intent.CATEGORY_OPENABLE);i.putExtra(Intent.EXTRA_TITLE,"pregador-completo-backup.json");startActivityForResult(i,1);}
    private void restore(){Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType("application/json");i.addCategory(Intent.CATEGORY_OPENABLE);startActivityForResult(i,2);}
    private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
}
