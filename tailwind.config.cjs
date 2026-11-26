module.exports = {
  darkMode: 'class', content: ['./index.html'],
  safelist: ['blue','zinc','purple','emerald','slate','stone','rose','amber','orange'].map(color=>'hover:border-'+color+'-400')
};
